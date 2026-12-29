import type { Metadata } from "next";
import { headers } from "next/headers";
import { can, storefrontThemeOf } from "@ecom/core";
import { getDb } from "@ecom/db";
import { AdminSurface } from "@/components/admin/admin-surface";
import { StoreEditor } from "@/components/admin/editor/store/store-editor";
import { ThemeInitScript } from "@/components/admin/theme-init-script";
import { ThemeSync } from "@/components/admin/theme-sync";
import { requireAdmin } from "@/lib/admin-page";
import { getAdminStyle } from "@/lib/admin-theme";
import { getFeatureFlags, getSettings } from "@/lib/services";
import { storeEditorState } from "@/lib/store-editor-state";
import { getMessages } from "@/messages";
import { editorCatalog } from "@/messages/editable/registry";

const m = getMessages().admin.storeEditor;

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: m.title,
  robots: { index: false, follow: false, nocache: true },
};

/**
 * Editorul magazinului (antet, meniuri, subsol, logo, textele fixe), pe tot ecranul. Cere `content.read`; fiecare scriere
 * cere `content.write` (iar antetul, subsolul și logo-ul și `settings.write`) pe server.
 */
export default async function StoreEditorPage() {
  const subject = await requireAdmin({ permission: "content.read" });
  const [initial, themeStyle, appearance, regional, blog, product] = await Promise.all([
    storeEditorState(subject),
    getAdminStyle(),
    getSettings().getGroup("appearance"),
    getSettings().getGroup("regional"),
    getFeatureFlags().isEnabled("blog"),
    getDb().product.findFirst({
      where: { status: "active", deletedAt: null },
      orderBy: { createdAt: "asc" },
      select: { slug: true },
    }),
  ]);
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const pages = [
    { id: "home", path: "/" },
    { id: "shop", path: "/magazin" },
    ...(product ? [{ id: "product", path: `/produs/${product.slug}` } as const] : []),
    { id: "cart", path: "/cos" },
    { id: "checkout", path: "/checkout" },
    { id: "account", path: "/cont" },
    { id: "login", path: "/autentificare" },
    { id: "contact", path: "/contact" },
    { id: "notFound", path: "/pagina-care-nu-exista" },
  ] as const;

  return (
    <AdminSurface themeStyle={themeStyle}>
      <ThemeInitScript nonce={nonce} />
      <ThemeSync />
      <StoreEditor
        initial={initial}
        texts={editorCatalog().map(({ key, area, original, vars, variant, locked }) => ({
          key,
          area,
          original,
          vars,
          variant,
          locked,
        }))}
        theme={storefrontThemeOf(appearance.theme)}
        pages={pages}
        canWrite={can(subject, "content.write")}
        canChangeSettings={can(subject, "settings.write")}
        canPickMedia={can(subject, "media.read")}
        blog={blog}
        locale={regional.locale}
        timeZone={regional.timezone}
      />
    </AdminSurface>
  );
}
