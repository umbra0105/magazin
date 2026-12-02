import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { can, sanitizeBlockHtml } from "@ecom/core";
import { CrumbLabel } from "@/components/admin/crumb-labels";
import { FaqEditor } from "@/components/admin/faq/faq-editor";
import { requireAdmin } from "@/lib/admin-page";
import { getFaqService } from "@/lib/cms-admin";
import { getMessages } from "@/messages";

const m = getMessages().admin.faq;

export const metadata: Metadata = { title: m.editor.editTitle };
export const dynamic = "force-dynamic";

/** Editorul unei întrebări: cere `content.read` și flag-ul `faq`; scrierile cer `content.write`. */
export default async function FaqEditPage({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "content.read", feature: "faq" });
  const { id } = await params;
  const service = getFaqService();
  const faq = await service.get(subject, id).catch((error: unknown) => {
    if ((error as { code?: string }).code === "CMS_FAQ_NOT_FOUND") notFound();
    throw error;
  });
  const { groups } = await service.overview(subject);
  return (
    <>
      <CrumbLabel label={faq.question} />
      <FaqEditor
        key={faq.id}
        id={faq.id}
        initial={{
          question: faq.question,
          // re-curățat și pentru editor: nu avem încredere în ce e în bază
          answer: sanitizeBlockHtml(faq.answer),
          categoryId: faq.categoryId,
          status: faq.status,
        }}
        categories={groups.flatMap((g) => (g.id ? [{ id: g.id, name: g.name ?? "" }] : []))}
        canWrite={can(subject, "content.write")}
      />
    </>
  );
}
