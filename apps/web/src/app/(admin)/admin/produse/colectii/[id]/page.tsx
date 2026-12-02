import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { COLLECTION_MAX_PRODUCTS, can } from "@ecom/core";
import { CollectionEditor } from "@/components/admin/collections/collection-editor";
import { CrumbLabel } from "@/components/admin/crumb-labels";
import { requireAdmin } from "@/lib/admin-page";
import { getCollectionService } from "@/lib/catalog";
import { withListVisibility } from "@/lib/collection-products";
import { getMessages } from "@/messages";

const m = getMessages().admin.collections;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Editorul unei colecții: cere `products.read`; salvarea și ștergerea cer `products.write`. */
export default async function CollectionPage({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "products.read" });
  const { id } = await params;
  const collection = await getCollectionService()
    .get(subject, id)
    .catch((error: unknown) => {
      if ((error as { code?: string }).code === "COLLECTION_NOT_FOUND") notFound();
      throw error;
    });
  const products = await withListVisibility(collection.products);
  return (
    <>
      <CrumbLabel label={collection.name} />
      <CollectionEditor
        key={collection.id}
        id={collection.id}
        type={collection.type}
        savedSlug={collection.slug}
        initial={{
          name: collection.name,
          slug: collection.slug,
          description: collection.description ?? "",
          seoTitle: collection.seoTitle ?? "",
          seoDescription: collection.seoDescription ?? "",
        }}
        products={products}
        maxProducts={COLLECTION_MAX_PRODUCTS}
        canWrite={can(subject, "products.write")}
      />
    </>
  );
}
