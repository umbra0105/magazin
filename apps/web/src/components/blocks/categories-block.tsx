import Link from "@/components/store-link";
import type { MenuNode } from "@ecom/core";
import { SectionHeading, StoreImage } from "@ecom/ui";
import { tileSpan } from "@/lib/storefront-layout";
import type { BlockProps } from "./block-context";
import { blockText } from "./block-text";
import { marked } from "./edit-mark";

const flatten = (nodes: readonly MenuNode[]): MenuNode[] =>
  nodes.flatMap((node) => [node, ...flatten(node.children)]);

/** Categorii evidențiate: primele rădăcini din meniu (automat) sau cele alese; categoriile fără produse nu apar. */
export function CategoriesBlock({ data, context }: BlockProps<"featuredCategories">) {
  let categories: MenuNode[];
  if (data.mode === "manual") {
    const byId = new Map(flatten(context.chrome.menu).map((node) => [node.id, node]));
    categories = data.categoryIds.flatMap((id) => {
      const node = byId.get(id);
      return node ? [node] : [];
    });
  } else {
    categories = context.chrome.menu.slice(0, data.count);
  }
  if (categories.length === 0) return null;
  const lede = blockText(data.text, context);
  return (
    <section className="flex flex-col gap-8">
      <SectionHeading
        title={marked(context, "title", blockText(data.title, context) ?? "")}
        {...(lede ? { lede: marked(context, "text", lede) } : {})}
      />
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-6">
        {categories.map((category, index) => (
          <li key={category.id} className={tileSpan(index, categories.length)}>
            <Link
              href={category.href}
              className="h-full group flex flex-col overflow-hidden rounded-card bg-card transition-colors duration-(--motion) hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              {category.image ? (
                <span className="relative isolate block aspect-4/3 overflow-hidden bg-media p-3 [&_img]:size-full [&_img]:object-contain [&_img]:mix-blend-multiply">
                  <StoreImage
                    src={category.image.src}
                    alt=""
                    width={category.image.width}
                    height={category.image.height}
                    sizes="(min-width: 64rem) 30vw, 50vw"
                  />
                </span>
              ) : null}
              <span className="p-5 text-lg font-semibold leading-snug">{category.name}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
