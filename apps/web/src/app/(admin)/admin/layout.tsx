import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { can, listNotifications, unreadNotificationCount } from "@ecom/core";
import { getDb } from "@ecom/db";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  buttonVariants,
} from "@ecom/ui";
import { AdminShell } from "@/components/admin/admin-shell";
import { AdminSurface } from "@/components/admin/admin-surface";
import { ThemeSync } from "@/components/admin/theme-sync";
import type { SidebarNavItem } from "@/components/admin/sidebar-nav";
import { ADMIN_NAV, visibleNav } from "@/lib/admin-nav";
import { getAdminAccess } from "@/lib/admin-page";
import { getAdminCounters } from "@/lib/admin-counters";
import { getAdminStyle } from "@/lib/admin-theme";
import { formatDateTime } from "@/lib/format-date";
import { getBranding, getFeatureFlags, getSettings } from "@/lib/services";
import { THEME_INIT_SCRIPT } from "@/lib/theme-choice";
import { getMessages } from "@/messages";

const m = getMessages().admin;

/**
 * Depinde de sesiune/setări la fiecare cerere: nu se prerandează la build (altfel build-ul ar cere DB și
 * ar îngheța conținutul în imaginea de build). Regula e pe segment, nu pe layout-ul rădăcină, ca
 * vitrina (Faza 7) să poată folosi cache și regenerare.
 */
export const dynamic = "force-dynamic";

// `noindex` și în meta; antetele `X-Robots-Tag` și `Cache-Control: no-store` vin din next.config.ts.
export const metadata: Metadata = {
  title: { default: m.metaTitle, template: `%s · ${m.metaTitle}` },
  robots: { index: false, follow: false, nocache: true },
};

/**
 * Paza zonei de admin. Layout-ul NU se re-rulează la navigarea între pagini, deci fiecare pagină își
 * cere singură `requireAdmin()`; aici se tratează încărcarea inițială: redirect la autentificare
 * (fără sesiune sau sesiune expirată), „acces interzis” (fără `admin.access`), altfel cadrul.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const decision = await getAdminAccess();
  if (decision.kind === "redirect") redirect(decision.location);
  // pus de middleware pe fiecare cerere a unei pagini dinamice; fără el scriptul de temă e blocat de politică
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  // Culorile și colțurile vin din tema magazinului, sigla din Branding; cache-ul serviciilor le face ieftine.
  const [branding, themeStyle] = await Promise.all([getBranding().getConfig(), getAdminStyle()]);

  if (decision.kind === "denied") {
    return (
      <AdminSurface themeStyle={themeStyle}>
        <ThemeSync />
        <div className="flex min-h-dvh items-center justify-center px-4 py-8">
          <main className="w-full max-w-md">
            <Card>
              <CardHeader>
                <CardTitle as="h1">{m.forbidden.title}</CardTitle>
                <CardDescription>{m.forbidden.noAdminAccess}</CardDescription>
              </CardHeader>
              <CardContent>
                <Link href="/cont" className={buttonVariants({ className: "w-full" })}>
                  {m.forbidden.toAccount}
                </Link>
              </CardContent>
            </Card>
          </main>
        </div>
      </AdminSurface>
    );
  }

  const { subject } = decision;
  const user = { userId: subject.userId, permissions: subject.permissions };
  const [flags, storeName, counters, regional, notifications, unread, demoData] = await Promise.all(
    [
      getFeatureFlags().list(),
      getSettings().get("general.storeName"),
      getAdminCounters(),
      getSettings().getGroup("regional"),
      listNotifications(getDb(), user, 20),
      unreadNotificationCount(getDb(), user),
      getSettings().get("install.demoData"),
    ],
  );
  // contoarele se arată doar când există ceva de rezolvat și doar la elementele pe care utilizatorul le poate deschide
  const countFor: Partial<Record<string, number>> = {
    allOrders: counters.ordersToProcess,
    payments: counters.paymentsAttention + counters.stuckEvents,
    emailTemplates: counters.emailsFailed,
    invoices: counters.invoicesAttention,
    returns: counters.returnsRequested,
    contentContact: counters.contactNew,
    reviews: counters.reviewsPending,
  };
  const enabled = new Set(flags.filter((f) => f.enabled).map((f) => f.key));
  const navItems: SidebarNavItem[] = visibleNav(ADMIN_NAV, {
    can: (permission) => can(subject, permission),
    isEnabled: (feature) => enabled.has(feature),
    has: () => demoData !== null,
  }).map((entry) => ({
    id: entry.id,
    href: entry.href,
    basePath: entry.basePath,
    label: m.nav[entry.id],
    // grup care se deschide și se închide: doar elementele permise (vezi `visibleNav`)
    ...(entry.children && {
      children: entry.children.map((child) => ({
        id: child.id,
        href: child.href,
        label: m.nav[child.id],
        ...(child.chapter && { chapter: m.navChapters[child.chapter] }),
        ...((countFor[child.id] ?? 0) > 0 && { count: countFor[child.id] as number }),
        ...(child.keepParams && { keepParams: child.keepParams }),
      })),
    }),
  }));

  return (
    <AdminSurface themeStyle={themeStyle}>
      {/* Aplică tema și starea barei laterale salvate înainte de primul paint (fără flash); vezi lib/theme-choice.ts. */}
      {/* nonce-ul politicii de conținut; browserul îl ascunde din DOM, de aceea fără avertisment la hidratare */}
      <script
        nonce={nonce}
        suppressHydrationWarning
        dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }}
      />
      {/* Același lucru la navigarea pe client (după autentificare), când scriptul de mai sus nu rulează. */}
      <ThemeSync />
      <AdminShell
        storeName={storeName}
        logoUrl={branding.logoUrl}
        email={subject.email}
        navItems={navItems}
        canCreateProduct={can(subject, "products.write")}
        bell={{
          unread,
          items: notifications.map((n) => ({
            id: n.id,
            title: n.title,
            context: n.context,
            href: n.href,
            read: n.read,
            whenText: formatDateTime(n.createdAt, regional.locale, regional.timezone),
          })),
        }}
      >
        {children}
      </AdminShell>
    </AdminSurface>
  );
}
