"use client";

import { Menu } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { Ref } from "react";
import { Counter, cn } from "@ecom/ui";
import { pathInGroup, type AdminNavSectionId } from "@/lib/admin-nav";
import { getMessages } from "@/messages";
import { NAV_ICONS, groupCount, shownCount, type SidebarNavItem } from "./sidebar-nav";

const m = getMessages().admin;

/** Scurtăturile din bara de jos, pe lângă «Meniu»; apar doar cele pe care utilizatorul le are în meniu. */
const SHORTCUTS: readonly AdminNavSectionId[] = ["dashboard", "orders", "catalog", "customers"];

const CELL =
  "flex h-full min-w-0 flex-1 flex-col items-center justify-center gap-0.5 text-label " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand";

/** Bara de jos de pe telefon: Acasă, Comenzi, Produse, Clienți și «Meniu» (care deschide tot). */
export function BottomNav({
  items,
  menuOpen,
  menuButton,
  onOpenMenu,
}: {
  items: SidebarNavItem[];
  menuOpen: boolean;
  menuButton: Ref<HTMLButtonElement>;
  onOpenMenu: () => void;
}) {
  const pathname = usePathname();
  return (
    <nav
      aria-label={m.shell.shortcuts}
      data-bottom-nav
      className="fixed inset-x-0 bottom-0 z-20 flex h-(--bottomnav-h) border-t border-line-subtle bg-surface-page lg:hidden"
    >
      {SHORTCUTS.flatMap((id) => items.filter((item) => item.id === id)).map((item) => {
        const Icon = NAV_ICONS[item.id];
        const active =
          item.id === "dashboard" ? pathname === "/admin" : pathInGroup(pathname, item.id, items);
        const count = groupCount(item);
        const countId = `bottom-nav-${item.id}-count`;
        return (
          <Link
            key={item.id}
            href={item.href}
            aria-current={active ? "true" : undefined}
            aria-describedby={count ? countId : undefined}
            className={cn(CELL, active ? "font-semibold text-ink" : "text-ink-secondary")}
          >
            <span
              className={cn(
                "relative flex h-7 w-12 items-center justify-center rounded-button",
                active && "bg-action text-action-fg",
              )}
            >
              <Icon aria-hidden="true" className="size-5" />
              {count ? (
                <Counter aria-hidden="true" className="absolute -top-1 right-0">
                  {shownCount(count)}
                </Counter>
              ) : null}
            </span>
            <span className="truncate">{item.label}</span>
            {count ? (
              <span id={countId} hidden>
                {m.counters.pending(count)}
              </span>
            ) : null}
          </Link>
        );
      })}
      <button
        ref={menuButton}
        type="button"
        aria-label={m.openMenu}
        aria-controls="admin-sidebar"
        aria-expanded={menuOpen}
        onClick={onOpenMenu}
        className={cn(CELL, "text-ink-secondary")}
      >
        <span className="flex h-7 w-12 items-center justify-center">
          <Menu aria-hidden="true" className="size-5" />
        </span>
        <span>{m.shell.menu}</span>
      </button>
    </nav>
  );
}
