import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import {
  BLOCK_APPEARANCE,
  BLOCK_DEFINITIONS,
  BLOCK_TYPES,
  HOME_PAGE_KEY,
  PLACEMENT_PATHS,
  applyTextTokens,
  can,
  createDefaultBlockData,
} from "@ecom/core";
import { AdminSurface } from "@/components/admin/admin-surface";
import { SiteEditor } from "@/components/admin/editor/site-editor";
import { ThemeSync } from "@/components/admin/theme-sync";
import { EnableStoreEditing } from "@/components/admin/editor/enable-store-editing";
import { requireAdmin } from "@/lib/admin-page";
import { getAdminStyle } from "@/lib/admin-theme";
import { getPageService } from "@/lib/cms-admin";
import { editorState } from "@/lib/cms-editor-state";
import { getFeatureFlags, getSettings } from "@/lib/services";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { ThemeInitScript } from "@/components/admin/theme-init-script";
import { getMessages } from "@/messages";

const m = getMessages().admin.siteEditor;

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: m.title,
  robots: { index: false, follow: false, nocache: true },
};

/**
 * Editorul de pe pagină, pe tot ecranul (în afara cadrului de admin, dar sub `/admin`). Cere `content.read`; fiecare scriere
 * cere `content.write` pe server.
 */
export default async function SiteEditorPage({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "content.read" });
  const { id } = await params;
  const service = getPageService();
  const page = await service.get(subject, id).catch((error: unknown) => {
    if ((error as { code?: string }).code === "CMS_PAGE_NOT_FOUND") notFound();
    throw error;
  });
  const [initial, options, themeStyle, chrome, regional, blog] = await Promise.all([
    editorState(subject, id),
    service.editorOptions(subject),
    getAdminStyle(),
    getStorefrontChrome(),
    getSettings().getGroup("regional"),
    getFeatureFlags().isEnabled("blog"),
  ]);
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const home = page.key === HOME_PAGE_KEY;
  const publicPath = home
    ? "/"
    : page.publishedPlacement
      ? PLACEMENT_PATHS[page.publishedPlacement]
      : `/${page.publishedSlug ?? page.slug ?? ""}`;

  return (
    <AdminSurface themeStyle={themeStyle}>
      <ThemeInitScript nonce={nonce} />
      <ThemeSync />
      {can(subject, "content.write") ? <EnableStoreEditing /> : null}
      <SiteEditor
        key={page.id}
        pageId={page.id}
        name={home ? m.homeName : applyTextTokens(page.title, chrome) || page.title}
        isHome={home}
        placement={page.placement}
        publicPath={publicPath}
        initial={initial}
        definitions={BLOCK_TYPES.map((type) => ({
          type,
          fields: BLOCK_DEFINITIONS[type].fields,
          defaults: createDefaultBlockData(type) as Record<string, unknown>,
          appearance: BLOCK_APPEARANCE[type],
        }))}
        hiddenTypes={blog ? [] : ["blogPosts"]}
        options={options}
        textValues={{ storeName: chrome.storeName, tagline: chrome.tagline }}
        canWrite={can(subject, "content.write")}
        canPickMedia={can(subject, "media.read")}
        locale={regional.locale}
        timeZone={regional.timezone}
      />
    </AdminSurface>
  );
}
