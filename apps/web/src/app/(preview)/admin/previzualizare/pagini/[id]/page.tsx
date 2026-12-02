import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { HOME_PAGE_KEY, applyTextTokens } from "@ecom/core";
import { PreviewBanner } from "@/components/admin/content/preview-banner";
import { contentPageBody } from "@/components/storefront/content-page-body";
import { homePageBody } from "@/components/storefront/home-page-body";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { requireAdmin } from "@/lib/admin-page";
import { getPageService } from "@/lib/cms-admin";
import { draftPageView } from "@/lib/cms-preview";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { getMessages } from "@/messages";

const m = getMessages().admin.content;

/**
 * Previzualizarea CIORNEI salvate (Faza 16b), într-o filă nouă: aceeași carcasă, aceleași componente și cititoare ca pagina
 * publică, fără bannerul de cookie-uri. Stă în grupul `(preview)`, în afara cadrului de admin, dar sub `/admin`: cere
 * `content.read` la fiecare cerere, iar antetele de admin (fără cache, fără indexare) i se aplică din `next.config.ts`.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: m.preview.title,
  robots: { index: false, follow: false, nocache: true },
};

export default async function PagePreview({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "content.read" });
  const { id } = await params;
  const page = await getPageService()
    .get(subject, id)
    .catch((error: unknown) => {
      if ((error as { code?: string }).code === "CMS_PAGE_NOT_FOUND") notFound();
      throw error;
    });
  const [chrome, view] = await Promise.all([getStorefrontChrome(), draftPageView(page)]);
  const home = page.key === HOME_PAGE_KEY;
  const body = home ? await homePageBody(view) : await contentPageBody(view);
  const name = home ? m.editor.homeTitle : applyTextTokens(page.title, chrome) || page.title;

  return (
    <>
      <PreviewBanner pageId={page.id} pageName={name} brokenBlocks={page.skipped.length} />
      <StorefrontShell chrome={chrome} year={new Date().getFullYear()} consent={false}>
        {body}
      </StorefrontShell>
    </>
  );
}
