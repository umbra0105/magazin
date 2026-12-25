import { SectionHeading, storeButtonVariants } from "@ecom/ui";
import { ProductGrid } from "@/components/storefront/catalog/product-grid";
import { listChosenProductsCached, listProductsCached } from "@/lib/storefront-catalog";
import { ContentLink } from "@/components/storefront/menu-link";
import type { BlockContext, BlockProps } from "./block-context";
import { blockButton, blockText } from "./block-text";

async function productsOf(data: BlockProps<"products">["data"], format: BlockContext["format"]) {
  if (data.source === "manual") {
    const ids = data.productIds ?? [];
    return ids.length === 0 ? [] : listChosenProductsCached(ids, format);
  }
  if (data.source === "collection" && data.collectionId === null) return [];
  const list = await listProductsCached(
    data.source === "collection" && data.collectionId ? { collectionId: data.collectionId } : {},
    data.source === "new" ? "new" : "recommended",
    0,
    data.count,
    format,
  );
  return list.items;
}

/**
 * Produse: recomandate, cele mai noi, dintr-o colecție sau alese manual, DOAR prin cititoarele cache-uite ale catalogului
 * (prețul vine de acolo; nimic nu se calculează aici). O listă goală ascunde secțiunea.
 */
export async function ProductsBlock({ data, context }: BlockProps<"products">) {
  const products = await productsOf(data, context.format);
  if (products.length === 0) return null;
  const title = blockText(data.title, context) ?? "";
  const lede = blockText(data.text, context);
  const more = blockButton(data.linkLabel, data.linkHref, context);
  const button = more ? (
    <ContentLink
      link={more.link}
      className={storeButtonVariants({ variant: context.kit ? "primary" : "secondary" })}
    >
      {more.label}
    </ContentLink>
  ) : undefined;
  return (
    <section className="flex flex-col gap-8" {...(context.kit && { "data-block": "products" })}>
      <SectionHeading
        title={title}
        {...(lede ? { lede } : {})}
        action={context.kit ? undefined : button}
      />
      <ProductGrid
        products={products}
        format={context.format}
        layout={context.cardLayout}
        label={title}
      />
      {context.kit && button ? (
        <div className="flex justify-center max-sm:*:w-full">{button}</div>
      ) : null}
    </section>
  );
}
