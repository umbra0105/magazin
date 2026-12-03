import type { Metadata } from "next";
import { NewCollectionForm } from "@/components/admin/collections/new-collection-form";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getMessages } from "@/messages";

const m = getMessages().admin.collections.form;

export const metadata: Metadata = { title: m.createTitle };
export const dynamic = "force-dynamic";

export default async function NewCollectionPage() {
  await requireAdmin({ permission: "products.write" });
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.createTitle} />
      <NewCollectionForm />
    </div>
  );
}
