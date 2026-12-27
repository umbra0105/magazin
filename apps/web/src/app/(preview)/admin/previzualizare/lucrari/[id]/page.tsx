import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPreviewWork } from "@ecom/core";
import { getDb } from "@ecom/db";
import { PreviewFrameBanner } from "@/components/admin/content/preview-banner";
import { workPageBody } from "@/components/storefront/portfolio/work-page-body";
import { StorefrontShell } from "@/components/storefront/storefront-shell";
import { requireAdmin } from "@/lib/admin-page";
import { getStorage } from "@/lib/media";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { getMessages } from "@/messages";

const m = getMessages().admin.portfolio.preview;
const back = getMessages().admin.content.preview.back;

/**
 * Previzualizarea variantei SALVATE a unei lucrări (ciornă sau publicată), într-o filă nouă, cu aceeași carcasă și aceleași
 * componente ca pagina publică. Stă sub `/admin`: cere `content.read` și funcția `portfolio` la fiecare cerere.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: m.title,
  robots: { index: false, follow: false, nocache: true },
};

export default async function PortfolioPreview({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "content.read", feature: "portfolio" });
  const { id } = await params;
  const work = await getPreviewWork(getDb(), getStorage(), subject, id);
  if (!work) notFound();
  const heading = (
    <h1 className="heading-display text-headline text-balance break-words">{work.title}</h1>
  );
  const [chrome, body] = await Promise.all([
    getStorefrontChrome(),
    workPageBody(work, [], heading),
  ]);

  return (
    <>
      <PreviewFrameBanner
        title={m.title}
        about={m.note}
        back={{ href: `/admin/continut/lucrari/${id}`, label: back }}
      >
        {work.status !== "published" ? <p data-preview-draft>{m.draft}</p> : null}
      </PreviewFrameBanner>
      <StorefrontShell chrome={chrome} year={new Date().getFullYear()} consent={false}>
        {body}
      </StorefrontShell>
    </>
  );
}
