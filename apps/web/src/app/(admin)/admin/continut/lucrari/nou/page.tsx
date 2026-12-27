import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/page-header";
import { NewWorkForm } from "@/components/admin/portfolio/new-work-form";
import { requireAdmin } from "@/lib/admin-page";
import { getMessages } from "@/messages";

const m = getMessages().admin.portfolio.create;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

export default async function NewPortfolioWorkPage() {
  await requireAdmin({ permission: "content.write", feature: "portfolio" });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      <NewWorkForm />
    </div>
  );
}
