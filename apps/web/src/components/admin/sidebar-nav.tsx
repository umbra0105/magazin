"use client";

import {
  ChartColumn,
  ChevronDown,
  House,
  Megaphone,
  Package,
  Settings,
  ShoppingBag,
  Store,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Fragment, useEffect, useState } from "react";
import { Counter, cn } from "@ecom/ui";
import { getMessages } from "@/messages";
import {
  activeItemId,
  itemHref,
  pathInGroup,
  type AdminNavIcon,
  type AdminNavItem,
  type AdminNavSectionId,
} from "@/lib/admin-nav";

export const NAV_ICONS: Record<AdminNavSectionId, LucideIcon> = {
  dashboard: House,
  orders: ShoppingBag,
  money: Wallet,
  catalog: Package,
  customers: Users,
  marketing: Megaphone,
  content: Store,
  reports: ChartColumn,
  settings: Settings,
};

/** Un sub-element al unui grup (ecranul unui grup din meniu). */
export interface SidebarNavChild extends Pick<AdminNavItem, "href" | "keepParams"> {
  id: AdminNavIcon;
  label: string;
  /** Contor de lucruri de rezolvat (doar când există, cu datele lui reale); lipsă sau 0 = fără contor. */
  count?: number;
  /** Titlul capitolului sub care stă (doar în «Setări»). */
  chapter?: string;
}

export interface SidebarNavItem {
  id: AdminNavSectionId;
  /** Destinația clicului la o intrare simplă (la un grup, primul element permis; grupul în sine nu e legătură). */
  href: string;
  /** Prefixul pentru starea activă a unei intrări simple. */
  basePath: string;
  label: string;
  /** Prezent = grup care se deschide și se închide, cu aceste sub-elemente (cele permise). */
  children?: SidebarNavChild[];
}

/** Câte lucruri așteaptă într-un grup: suma contoarelor ecranelor lui. */
export const groupCount = (item: SidebarNavItem): number =>
  (item.children ?? []).reduce((sum, child) => sum + (child.count ?? 0), 0);

export const shownCount = (count: number): string => (count > 99 ? "99+" : String(count));

const ROW =
  "flex h-(--control-h) items-center gap-3 rounded-button px-3 text-body transition-colors duration-(--motion) " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface-page";
const IDLE = "text-ink hover:bg-surface-hover";
const CURRENT = "bg-action font-semibold text-action-fg";

/**
 * Meniul din stânga (pe telefon, foaia «Meniu»). O intrare cu `children` e un GRUP: un buton cu săgeată (`aria-expanded`) care
 * deschide sau închide lista de sub-elemente. Grupul se deschide singur pe paginile ecranelor lui, iar elementul curent e
 * evidențiat (`aria-current="page"`); închis manual pe una din paginile lui, titlul rămâne marcat activ. Logica nu știe de un
 * anumit grup: orice intrare cu `children` se desenează la fel.
 */
export function SidebarNav({
  items,
  label,
  collapsed = false,
  onExpand,
}: {
  items: SidebarNavItem[];
  label: string;
  /** Bara e pliată la 64 px (doar pe desktop): etichetele sunt ascunse vizual, grupurile desfac bara la click. */
  collapsed?: boolean;
  onExpand?: () => void;
}) {
  const pathname = usePathname();
  return (
    <nav aria-label={label}>
      <ul className="flex flex-col gap-1">
        {items.map((item) =>
          item.children ? (
            <SidebarGroup
              key={item.id}
              item={item}
              children={item.children}
              items={items}
              pathname={pathname}
              collapsed={collapsed}
              onExpand={onExpand}
            />
          ) : (
            <SidebarLink key={item.id} item={item} pathname={pathname} />
          ),
        )}
      </ul>
    </nav>
  );
}

function SidebarLink({ item, pathname }: { item: SidebarNavItem; pathname: string }) {
  const Icon = NAV_ICONS[item.id];
  const active =
    item.basePath === "/admin"
      ? pathname === "/admin"
      : pathname === item.basePath || pathname.startsWith(`${item.basePath}/`);
  return (
    <li>
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        title={item.label}
        className={cn(ROW, active ? CURRENT : IDLE)}
      >
        <Icon aria-hidden="true" className="size-5 shrink-0" />
        <span data-sidebar-label className="truncate">
          {item.label}
        </span>
      </Link>
    </li>
  );
}

function SidebarGroup({
  item,
  children,
  items,
  pathname,
  collapsed,
  onExpand,
}: {
  item: SidebarNavItem;
  children: SidebarNavChild[];
  items: SidebarNavItem[];
  pathname: string;
  collapsed: boolean;
  onExpand: (() => void) | undefined;
}) {
  const searchParams = useSearchParams();
  const Icon = NAV_ICONS[item.id];
  const inGroup = pathInGroup(pathname, item.id, items);
  // pe paginile grupului pornește deschis (și pe server, ca să nu difere de client)
  const [open, setOpen] = useState(inGroup);
  // navigarea pe o pagină a grupului îl deschide (de exemplu din firimituri, după ce l-ai închis manual)
  useEffect(() => {
    if (inGroup) setOpen(true);
  }, [pathname, inGroup]);

  // elementul curent se alege dintre toate ecranele meniului: `/admin/comenzi/plati` nu e și «Comenzi»
  const activeId = activeItemId(
    pathname,
    items.flatMap((entry) => entry.children ?? []),
  );
  const current = children.find((child) => child.id === activeId);
  const listId = `nav-group-${item.id}`;
  const count = groupCount(item);
  const countId = `${listId}-count`;

  return (
    <li data-nav-group={item.id}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={listId}
        aria-describedby={count ? countId : undefined}
        data-active={inGroup ? "true" : undefined}
        title={item.label}
        onClick={() => {
          // pliată (doar ≥ lg): primul click desface bara și deschide grupul, ca să se vadă elementele
          if (collapsed && onExpand && window.matchMedia("(min-width: 64rem)").matches) {
            onExpand();
            setOpen(true);
            return;
          }
          setOpen((value) => !value);
        }}
        className={cn(ROW, IDLE, "w-full text-left", inGroup && "font-semibold")}
      >
        <Icon aria-hidden="true" className="size-5 shrink-0" />
        <span data-sidebar-label className="flex-1 truncate">
          {item.label}
        </span>
        {count ? (
          // în afara numelui butonului («Comenzi»), dar anunțat ca descriere
          <Counter
            aria-hidden="true"
            data-sidebar-hide
            data-nav-group-count={item.id}
            className="bg-surface-hover text-ink"
          >
            {shownCount(count)}
          </Counter>
        ) : null}
        <ChevronDown
          aria-hidden="true"
          data-sidebar-hide
          className={cn(
            "size-4 shrink-0 transition-transform duration-(--motion)",
            open && "rotate-180",
          )}
        />
      </button>
      {count ? (
        <span id={countId} hidden>
          {getMessages().admin.counters.pending(count)}
        </span>
      ) : null}
      {/* `hidden` scoate lista din ordinea de tab și din arborele de accesibilitate cât e închisă */}
      <ul id={listId} hidden={!open} data-sidebar-hide className="mt-1 space-y-1 pl-8">
        {children.map((child, index) => {
          const active = child.id === activeId;
          return (
            <Fragment key={child.id}>
              {child.chapter && child.chapter !== children[index - 1]?.chapter ? (
                <li
                  role="presentation"
                  data-nav-chapter
                  className="px-3 pt-3 text-label text-kicker"
                >
                  {child.chapter}
                </li>
              ) : null}
              <li>
                <Link
                  href={active ? child.href : itemHref(child, current, searchParams)}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    ROW,
                    "gap-2",
                    active ? CURRENT : "text-ink-secondary hover:bg-surface-hover hover:text-ink",
                  )}
                >
                  <span className="flex-1 truncate">{child.label}</span>
                  {child.count ? (
                    <Counter
                      data-nav-count={child.id}
                      aria-label={getMessages().admin.counters.pending(child.count)}
                      className={active ? "bg-action-fg text-action" : "bg-surface-hover text-ink"}
                    >
                      {shownCount(child.count)}
                    </Counter>
                  ) : null}
                </Link>
              </li>
            </Fragment>
          );
        })}
      </ul>
    </li>
  );
}
