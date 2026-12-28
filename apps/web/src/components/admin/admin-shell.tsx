"use client";

import { CircleUser, PanelLeftClose, PanelLeftOpen, Plus, SunMoon, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { buttonVariants, cn } from "@ecom/ui";
import {
  SIDEBAR_ATTRIBUTE,
  applySidebarChoice,
  writeSidebarChoice,
  type SidebarChoice,
} from "@/lib/sidebar-choice";
import { getMessages } from "@/messages";
import { BottomNav } from "./bottom-nav";
import { Breadcrumbs } from "./breadcrumbs";
import { CrumbLabelsProvider } from "./crumb-labels";
import { ScreenSearch } from "./screen-search";
import { SidebarNav, type SidebarNavItem } from "./sidebar-nav";
import { ThemeToggle, toggleTheme } from "./theme-toggle";
import { UserMenu } from "./user-menu";
import { NotificationsBell, type BellItem } from "./notifications/notifications-bell";

const m = getMessages().admin;

/** Sigla magazinului (`logoUrl` din Branding) sau, până există sau dacă nu se încarcă, inițiala numelui pe fundal neutru. */
export function StoreMark({
  storeName,
  logoUrl,
  copy = false,
}: {
  storeName: string;
  logoUrl: string | null;
  /** A doua siglă din pagină (bara de sus de pe telefon): fără marcajele după care e găsită cea principală. */
  copy?: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  if (logoUrl && failedUrl !== logoUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- adresa o alege magazinul din Branding (https sau cale locală, validată de Zod); nu trece prin optimizatorul de imagini
      <img
        src={logoUrl}
        alt=""
        data-store-logo={copy ? undefined : true}
        onError={() => setFailedUrl(logoUrl)}
        className="size-8 shrink-0 rounded-lg object-contain"
      />
    );
  }
  const initial = Array.from(storeName.trim())[0]?.toUpperCase() ?? "";
  return (
    <span
      aria-hidden="true"
      data-store-initial={copy ? undefined : true}
      className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-action text-body font-semibold text-action-fg"
    >
      {initial}
    </span>
  );
}

const PANEL_ROW =
  "flex h-(--control-h) items-center gap-3 rounded-button px-3 text-body transition-colors duration-(--motion) hover:bg-surface-hover " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

/**
 * Cadrul zonei de admin. Pe calculator: meniul în stânga (pliabil la 64 px), sus căutarea de ecrane, «Produs nou», tema,
 * clopoțelul și utilizatorul, apoi firimiturile și conținutul. Pe telefon: bara de sus (sigla și numele), bara de jos cu
 * scurtături și «Meniu», care deschide peste tot ecranul același meniu. Navigabil de la tastatură: ordinea de tab e
 * skip-link → meniu → bara de sus → conținut; Escape închide meniul de pe telefon și întoarce focusul pe «Meniu».
 */
export function AdminShell({
  storeName,
  logoUrl,
  email,
  navItems,
  bell,
  canCreateProduct,
  children,
}: {
  storeName: string;
  logoUrl: string | null;
  email: string;
  navItems: SidebarNavItem[];
  bell: { items: BellItem[]; unread: number };
  /** Utilizatorul are dreptul de a crea produse (butonul «Produs nou» din bara de sus). */
  canCreateProduct: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);

  // Starea pliată o pune scriptul din <head> pe <html> înainte de primul paint; aici doar o citim ca să știe butonul.
  useEffect(() => {
    setCollapsed(document.documentElement.getAttribute(SIDEBAR_ATTRIBUTE) === "collapsed");
  }, []);

  function chooseSidebar(next: SidebarChoice) {
    setCollapsed(next === "collapsed");
    applySidebarChoice(next);
    writeSidebarChoice(next); // fără stocare, alegerea rămâne valabilă pe pagina curentă
  }

  // Sertarul se închide la navigare.
  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    closeButton.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const CollapseIcon = collapsed ? PanelLeftOpen : PanelLeftClose;
  const collapseLabel = collapsed ? m.expandMenu : m.collapseMenu;

  return (
    <CrumbLabelsProvider>
      <div
        data-admin-shell
        className="min-h-dvh bg-surface-page text-ink lg:grid lg:grid-cols-[var(--sidebar-w)_minmax(0,1fr)]"
      >
        <a
          href="#main-content"
          className={
            "sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[60] focus:rounded-md " +
            "focus:border focus:border-line-control focus:bg-surface-page focus:px-4 focus:py-2 focus:text-body " +
            "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          }
        >
          {m.skipToContent}
        </a>

        <aside
          id="admin-sidebar"
          className={cn(
            "fixed inset-0 z-40 flex flex-col overflow-y-auto bg-surface-page " +
              "lg:sticky lg:top-0 lg:z-auto lg:h-dvh lg:border-r lg:border-line-subtle",
            // Închis pe telefon: ascuns ȘI scos din ordinea de tab (invisible).
            !open && "max-lg:invisible",
          )}
        >
          <div className="hidden h-(--topbar-h) shrink-0 items-center gap-3 border-b border-line-subtle px-4 lg:flex">
            <StoreMark storeName={storeName} logoUrl={logoUrl} />
            <span data-sidebar-label className="truncate text-section">
              {storeName}
            </span>
          </div>
          <div className="flex shrink-0 items-center justify-between gap-2 px-4 pb-1 pt-3 lg:hidden">
            <p className="text-section">{m.shell.menuTitle}</p>
            <button
              ref={closeButton}
              type="button"
              aria-label={m.closeMenu}
              onClick={() => {
                setOpen(false);
                menuButton.current?.focus();
              }}
              className="flex size-(--control-h) items-center justify-center rounded-button transition-colors duration-(--motion) hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </div>
          <div className="flex flex-1 flex-col gap-3 p-3">
            <ScreenSearch items={navItems} className="lg:hidden" />
            <SidebarNav
              items={navItems}
              label={m.sidebarLabel}
              collapsed={collapsed}
              onExpand={() => chooseSidebar("expanded")}
            />
            <div className="flex flex-col gap-1 border-t border-line-subtle pt-3 lg:hidden">
              <button type="button" onClick={toggleTheme} className={cn(PANEL_ROW, "text-left")}>
                <SunMoon aria-hidden="true" className="size-5 shrink-0" />
                {m.shell.themeRow}
              </button>
              <Link href="/admin/contul-meu" className={PANEL_ROW}>
                <CircleUser aria-hidden="true" className="size-5 shrink-0" />
                {m.shell.account}
              </Link>
            </div>
            <button
              type="button"
              onClick={() => chooseSidebar(collapsed ? "expanded" : "collapsed")}
              aria-label={collapseLabel}
              aria-controls="admin-sidebar"
              aria-expanded={!collapsed}
              title={collapseLabel}
              data-sidebar-toggle
              className="mt-auto hidden h-(--control-h) shrink-0 items-center gap-3 rounded-button px-3 text-body text-ink-secondary transition-colors duration-(--motion) hover:bg-surface-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand lg:flex"
            >
              <CollapseIcon aria-hidden="true" className="size-5 shrink-0" />
              <span data-sidebar-label className="truncate">
                {collapseLabel}
              </span>
            </button>
          </div>
        </aside>

        <div className="flex min-w-0 flex-col">
          <header className="sticky top-0 z-20 flex h-(--topbar-h) items-center gap-2 border-b border-line-subtle bg-surface-page px-4 lg:px-6">
            <div className="flex min-w-0 flex-1 items-center gap-3 lg:hidden">
              <StoreMark storeName={storeName} logoUrl={logoUrl} copy />
              <span className="truncate text-section">{storeName}</span>
            </div>
            <div className="hidden min-w-0 flex-1 lg:block">
              <ScreenSearch items={navItems} className="max-w-md" shortcut />
            </div>
            {canCreateProduct && !pathname.startsWith("/admin/produse") ? (
              <Link
                href="/admin/produse/nou"
                className={buttonVariants({ variant: "outline", className: "max-lg:hidden" })}
              >
                <Plus aria-hidden="true" className="size-4" />
                {m.shell.newProduct}
              </Link>
            ) : null}
            <ThemeToggle />
            <NotificationsBell items={bell.items} unread={bell.unread} />
            <UserMenu email={email} />
          </header>
          <Breadcrumbs sections={navItems} />
          <main
            id="main-content"
            tabIndex={-1}
            className="p-4 focus-visible:outline-none max-lg:pb-24 lg:p-6"
          >
            {children}
          </main>
        </div>

        <BottomNav
          items={navItems}
          menuOpen={open}
          menuButton={menuButton}
          onOpenMenu={() => setOpen(true)}
        />
      </div>
    </CrumbLabelsProvider>
  );
}
