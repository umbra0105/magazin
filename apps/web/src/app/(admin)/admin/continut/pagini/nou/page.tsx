import type { Metadata } from "next";
import { NewPageForm } from "@/components/admin/content/new-page-form";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { templateViews } from "@/lib/cms-templates";
import { getMessages } from "@/messages";

const m = getMessages().admin.content.newPage;

export const metadata: Metadata = { title: m.title };

/** Pagină nouă: cere `content.write`. */
export default async function NewContentPage() {
  await requireAdmin({ permission: "content.write" });
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      <NewPageForm templates={templateViews()} />
    </div>
  );
}
