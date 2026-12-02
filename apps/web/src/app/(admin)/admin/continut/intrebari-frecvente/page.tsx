import type { Metadata } from "next";
import { can } from "@ecom/core";
import { FaqList } from "@/components/admin/faq/faq-list";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getFaqService } from "@/lib/cms-admin";
import { getMessages } from "@/messages";

const m = getMessages().admin.faq;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Întrebările frecvente, pe categorii. Cere `content.read` și flag-ul `faq`. */
export default async function FaqAdminPage() {
  const subject = await requireAdmin({ permission: "content.read", feature: "faq" });
  const { groups } = await getFaqService().overview(subject);
  const canWrite = can(subject, "content.write");
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PageHeader
        title={m.title}
        count={groups.reduce((sum, group) => sum + group.items.length, 0)}
        description={m.description}
        notes={canWrite ? [] : [m.readOnly]}
      />
      <FaqList groups={groups} canWrite={canWrite} />
    </div>
  );
}
