import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PreviewFrameBanner } from "@/components/admin/content/preview-banner";
import { LegalArticle } from "@/components/legal/legal-article";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { requireAdmin } from "@/lib/admin-page";
import { getLegalService } from "@/lib/legal-admin";
import { renderLegalHtml } from "@/lib/legal-rich-text";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { getMessages } from "@/messages";

const m = getMessages().admin.legal.preview;

/**
 * Previzualizarea unei versiuni de pagină legală, într-o filă nouă: aceeași carcasă și aceeași randare ca pagina publică.
 * Cere `legal.read` la fiecare cerere; antetele de admin (fără cache, fără indexare) vin din `next.config.ts`.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: m.title,
  robots: { index: false, follow: false, nocache: true },
};

export default async function LegalPreview({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "legal.read" });
  const { id } = await params;
  const version = await getLegalService()
    .getVersion(subject, id)
    .catch((error: unknown) => {
      if ((error as { code?: string }).code === "LEGAL_VERSION_NOT_FOUND") notFound();
      throw error;
    });
  const [chrome, html] = await Promise.all([
    getStorefrontChrome(),
    renderLegalHtml(version.contentHtml),
  ]);
  const meta =
    version.status === "draft" ? m.draft(version.versionNumber) : m.version(version.versionNumber);

  return (
    <>
      <PreviewFrameBanner
        title={m.title}
        about={meta}
        back={{ href: `/admin/continut/pagini-legale/${version.kind}`, label: m.back }}
      />
      <StorefrontShell chrome={chrome} year={new Date().getFullYear()} consent={false}>
        <LegalArticle kind={version.kind} title={version.title} meta={meta} html={html} />
      </StorefrontShell>
    </>
  );
}
