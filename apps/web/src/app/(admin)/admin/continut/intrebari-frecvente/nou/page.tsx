import type { Metadata } from "next";
import { FaqEditor } from "@/components/admin/faq/faq-editor";
import { requireAdmin } from "@/lib/admin-page";
import { getFaqService } from "@/lib/cms-admin";
import { getMessages } from "@/messages";

const m = getMessages().admin.faq;

export const metadata: Metadata = { title: m.editor.createTitle };
export const dynamic = "force-dynamic";

/** Întrebare nouă: cere `content.write` și flag-ul `faq`. */
export default async function NewFaqPage() {
  const subject = await requireAdmin({ permission: "content.write", feature: "faq" });
  const { groups } = await getFaqService().overview(subject);
  return (
    <FaqEditor
      id={null}
      initial={{ question: "", answer: "", categoryId: null, status: "draft" }}
      categories={groups.flatMap((g) => (g.id ? [{ id: g.id, name: g.name ?? "" }] : []))}
      canWrite
    />
  );
}
