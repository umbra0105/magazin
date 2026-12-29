import Link from "@/components/store-link";
import { listBrandsCached } from "@/lib/storefront-catalog";
import { brandHref } from "@/lib/storefront-urls";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { editField } from "./edit-mark";

/** Câte mărci se citesc când sunt alese manual. */
const ALL_BRANDS = 500;

/** Mărcile cu produse active: primele N (automat) sau cele alese, în ordinea aleasă. */
export async function BrandsBlock({ data, context }: BlockProps<"brands">) {
  let brands = await listBrandsCached(data.mode === "manual" ? ALL_BRANDS : data.count);
  if (data.mode === "manual") {
    const byId = new Map(brands.map((brand) => [brand.id, brand]));
    brands = data.brandIds.flatMap((id) => {
      const brand = byId.get(id);
      return brand ? [brand] : [];
    });
  }
  if (brands.length === 0) return null;
  return (
    <section aria-label={blockText(data.label, context)} className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold" {...editField(context, "title")}>
        {blockText(data.title, context)}
      </h2>
      <ul className="flex flex-wrap gap-x-8 gap-y-3 text-ink-secondary">
        {brands.map((brand) => (
          <li key={brand.slug} className="text-lg font-medium">
            <Link
              href={brandHref(brand.slug)}
              className="rounded-sm hover:text-ink hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {brand.name}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
