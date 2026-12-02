import { SectionHeading, storeButtonVariants } from "@ecom/ui";
import { ProductGrid } from "@/components/storefront/catalog/product-grid";
import { listProductsCached } from "@/lib/storefront-catalog";
import { ContentLink } from "@/components/storefront/menu-link";
import type { BlockProps } from "./block-context";
import { blockButton, blockText } from "./block-text";

/**
 * Produse: recomandate, cele mai noi sau dintr-o colecție, DOAR prin cititorul cache-uit al catalogului (prețul vine de
 * acolo; nimic nu se calculează aici). O listă goală ascunde secțiunea.
 */
export async function ProductsBlock({ data, context }: BlockProps<"products">) {
  if (data.source === "collection" && data.collectionId === null) return null;
  const list = await listProductsCached(
    data.source === "collection" && data.collectionId ? { collectionId: data.collectionId } : {},
    data.source === "new" ? "new" : "recommended",
    0,
    data.count,
    context.format,
  );
  if (list.items.length === 0) return null;
  const title = blockText(data.title, context) ?? "";
  const lede = blockText(data.text, context);
  const more = blockButton(data.linkLabel, data.linkHref, context);
  return (
    <section className="flex flex-col gap-8">
      <SectionHeading
        title={title}
        {...(lede ? { lede } : {})}
        action={
          more ? (
            <ContentLink link={more.link} className={storeButtonVariants({ variant: "secondary" })}>
              {more.label}
            </ContentLink>
          ) : undefined
        }
      />
      <ProductGrid
        products={list.items}
        format={context.format}
        layout={context.cardLayout}
        label={title}
      />
    </section>
  );
}
