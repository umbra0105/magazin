"use client";

import { Menu, Search } from "lucide-react";
import { useState } from "react";
import { NavSheet, StoreButton } from "@ecom/ui";
import { getStoreMessages } from "@/messages/store";

const header = getStoreMessages().storefront.header;
const m = getStoreMessages().showcase.chrome;

export interface KitMenuLink {
  id: string;
  label: string;
  href: string;
  external: boolean;
  openInNewTab: boolean;
}

const ROW =
  "flex min-h-12 items-center rounded-card px-4 text-lg font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";

/** Meniul de pe telefon al kitului: legăturile din meniul «header-extra» și căutarea, într-un panou din stânga. */
export function KitMenu({ links }: { links: readonly KitMenuLink[] }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <StoreButton
        variant="ghost"
        size="icon"
        aria-label={header.openMenu}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Menu aria-hidden="true" className="size-6" />
      </StoreButton>
      <NavSheet
        open={open}
        onClose={() => setOpen(false)}
        title={header.menuTitle}
        closeLabel={header.closeMenu}
      >
        <nav
          aria-label={header.menuTitle}
          className="px-3 py-3"
          data-kit-menu
          onClick={(event) => {
            if ((event.target as HTMLElement).closest("a")) setOpen(false);
          }}
        >
          <ul className="flex flex-col gap-1">
            {links.map((link) => (
              <li key={link.id}>
                <a
                  href={link.href}
                  {...(link.openInNewTab && { target: "_blank" })}
                  {...((link.external || link.openInNewTab) && { rel: "noopener noreferrer" })}
                  className={ROW}
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <form action="/cautare" role="search" className="flex gap-2 px-7 pb-6">
          <input
            type="text"
            name="q"
            aria-label={m.search}
            placeholder={m.search}
            enterKeyHint="search"
            className="min-h-12 min-w-0 flex-1 rounded-button border border-line-control bg-surface-page px-4"
          />
          <StoreButton type="submit" size="icon" aria-label={m.searchAction}>
            <Search aria-hidden="true" className="size-5" />
          </StoreButton>
        </form>
      </NavSheet>
    </>
  );
}
