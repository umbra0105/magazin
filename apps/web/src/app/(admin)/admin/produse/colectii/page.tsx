import type { Metadata } from "next";
import { can } from "@ecom/core";
import { CollectionList } from "@/components/admin/collections/collection-list";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getCollectionService } from "@/lib/catalog";
import { getMessages } from "@/messages";

const m = getMessages().admin.collections;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Colecțiile. Cere `products.read`; scrierile cer `products.write` (verificat pe server la fiecare acțiune). */
export default async function CollectionsPage() {
  const subject = await requireAdmin({ permission: "products.read" });
  const rows = await getCollectionService().list(subject);
  const canWrite = can(subject, "products.write");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.title}
        count={rows.length}
        description={m.description}
        notes={canWrite ? [] : [m.readOnly]}
      />
      <CollectionList
        canWrite={canWrite}
        rows={rows.map((row) => ({
          id: row.id,
          name: row.name,
          slug: row.slug,
          type: row.type,
          productCount: row.productCount,
        }))}
      />
    </div>
  );
}
