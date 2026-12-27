import type { Metadata } from "next";
import { notFound } from "next/navigation";
import {
  PORTFOLIO_EQUIPMENT_MAX,
  PORTFOLIO_FAQ_MAX,
  PORTFOLIO_GALLERY_MAX,
  PORTFOLIO_RICH_FIELDS,
  PORTFOLIO_STEPS_MAX,
  can,
} from "@ecom/core";
import { CrumbLabel } from "@/components/admin/crumb-labels";
import { WorkEditor } from "@/components/admin/portfolio/work-editor";
import { requireAdmin } from "@/lib/admin-page";
import { mediaThumbs } from "@/lib/banner-admin";
import { getPortfolioService } from "@/lib/cms-admin";
import { renderDescriptionForEditor } from "@/lib/rich-text";
import { getMessages } from "@/messages";

const m = getMessages().admin.portfolio;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Editorul unei lucrări: cere `content.read` și funcția `portfolio`; scrierile cer `content.write`. */
export default async function PortfolioWorkPage({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "content.read", feature: "portfolio" });
  const { id } = await params;
  const service = getPortfolioService();
  const work = await service.get(subject, id).catch((error: unknown) => {
    if ((error as { code?: string }).code === "CMS_PORTFOLIO_WORK_NOT_FOUND") notFound();
    throw error;
  });
  const [types, pages, thumbs, rich] = await Promise.all([
    service.listTypes(subject),
    service.listServicePages(subject),
    mediaThumbs(subject, [
      work.coverMediaId,
      work.beforeMediaId,
      work.afterMediaId,
      ...work.gallery.map((item) => item.mediaId),
    ]),
    Promise.all(PORTFOLIO_RICH_FIELDS.map((field) => renderDescriptionForEditor(work[field]))),
  ]);
  const { id: workId, status, ...values } = work;
  const texts = Object.fromEntries(
    PORTFOLIO_RICH_FIELDS.map((field, index) => [field, rich[index] ?? ""]),
  ) as Record<(typeof PORTFOLIO_RICH_FIELDS)[number], string>;
  return (
    <>
      <CrumbLabel label={work.title} />
      <WorkEditor
        key={workId}
        id={workId}
        saved={{ title: work.title, slug: work.slug }}
        status={status}
        initial={{ ...values, ...texts }}
        types={types.map((type) => ({ id: type.id, name: type.name }))}
        pages={pages}
        thumbs={thumbs}
        limits={{
          gallery: PORTFOLIO_GALLERY_MAX,
          steps: PORTFOLIO_STEPS_MAX,
          equipment: PORTFOLIO_EQUIPMENT_MAX,
          faq: PORTFOLIO_FAQ_MAX,
        }}
        canWrite={can(subject, "content.write")}
        canPickMedia={can(subject, "media.read")}
      />
    </>
  );
}
