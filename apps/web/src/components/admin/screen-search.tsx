"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { SearchSelect, cn } from "@ecom/ui";
import { getMessages } from "@/messages";
import type { SidebarNavItem } from "./sidebar-nav";

const t = getMessages().admin.shell;

/** Ecranele din meniu, adică exact cele la care utilizatorul are dreptul, cu grupul lor («Stoc · Produse»). */
export function screenOptions(
  items: readonly SidebarNavItem[],
): { value: string; label: string }[] {
  return items.flatMap((item) =>
    item.children
      ? item.children.map((child) => ({
          value: child.href,
          label: `${child.label} · ${item.label}`,
        }))
      : [{ value: item.href, label: item.label }],
  );
}

/**
 * «Caută un ecran» (și Ctrl K / ⌘ K): o listă cu căutare peste ecranele din meniu. Nu caută în date (comenzi, clienți, produse)
 * și nu pleacă nicio cerere: alegerea deschide ecranul.
 */
export function ScreenSearch({
  items,
  className,
  shortcut = false,
}: {
  items: readonly SidebarNavItem[];
  className?: string;
  /** Arată scurtătura în câmp (bara de sus, pe calculator). */
  shortcut?: boolean;
}) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "k") return;
      const input = box.current?.querySelector("input");
      // sunt două câmpuri (bara de sus și foaia de pe telefon): răspunde doar cel care se vede
      if (!input || !input.checkVisibility({ visibilityProperty: true })) return;
      event.preventDefault();
      input.focus();
      input.click();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div ref={box} className={cn("relative", className)}>
      <Search
        aria-hidden="true"
        className="pointer-events-none absolute left-3 top-1/2 z-10 size-4 -translate-y-1/2 text-ink-secondary"
      />
      <SearchSelect
        options={screenOptions(items)}
        value=""
        onValueChange={(href) => {
          box.current?.querySelector("input")?.blur();
          router.push(href);
        }}
        aria-label={t.searchLabel}
        placeholder={t.searchPlaceholder}
        listLabel={t.searchList}
        noResultsText={t.searchNone}
        resultsText={t.searchResults}
        autoComplete="off"
        wrapperClassName="[&>svg]:hidden"
        className={cn("rounded-search pl-9", shortcut ? "pr-16" : "pr-3")}
      />
      {shortcut ? (
        <kbd
          aria-hidden="true"
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded-md border border-line-subtle px-1.5 text-label text-ink-secondary"
        >
          {t.searchShortcut}
        </kbd>
      ) : null}
    </div>
  );
}
