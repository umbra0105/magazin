import { Search } from "lucide-react";
import type { MenuNode } from "@ecom/core";
import { StoreButton, storeButtonVariants } from "@ecom/ui";
import Link from "@/components/store-link";
import { getStoreMessages } from "@/messages/store";

const m = getStoreMessages().showcase.chrome;

/** Pe «Magazin», cu un kit: căutarea și categoriile, la îndemână. */
export function KitShopTools({ menu }: { menu: readonly MenuNode[] }) {
  return (
    <div className="flex flex-col gap-4" data-kit-shop-tools>
      <form action="/cautare" role="search" className="flex max-w-xl gap-2">
        <input
          type="text"
          name="q"
          aria-label={m.search}
          placeholder={m.search}
          enterKeyHint="search"
          className="min-h-12 min-w-0 flex-1 rounded-button border border-line-control bg-surface-page px-5"
        />
        <StoreButton type="submit" size="icon" aria-label={m.searchAction}>
          <Search aria-hidden="true" className="size-5" />
        </StoreButton>
      </form>
      {menu.length > 0 ? (
        <nav aria-label={m.categories}>
          <ul className="flex gap-2 overflow-x-auto pb-1 md:flex-wrap">
            {menu.map((node) => (
              <li key={node.id} className="shrink-0">
                <Link
                  href={node.href}
                  className={storeButtonVariants({ variant: "secondary", size: "md" })}
                >
                  {node.name}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      ) : null}
    </div>
  );
}
