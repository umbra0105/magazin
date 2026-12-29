import type { Db } from "../db-tx";
import { MENU_DEFAULT_DEPTH, MENU_KEYS, type MenuKey, type MenuLinkType } from "./constants";
import { DEFAULT_MENU_ITEMS } from "./defaults";
import { isExternalHttps, isSafeLink } from "./links";
import { resolveTargets, targetKey, type TargetInfo, type TargetRef } from "./menu-targets";
import type { MenuItemDraft as DraftItem } from "./menu-service";

/** Citirea meniurilor, comună adminului și vitrinei: arborele elementelor, cu adresa fiecăruia rezolvată acum. */

export interface MenuItemView {
  id: string;
  label: string;
  linkType: MenuLinkType;
  targetId: string | null;
  url: string | null;
  openInNewTab: boolean;
  /** Rămâne în meniu, dar nu se arată. */
  hidden: boolean;
  /** Numele de azi al țintei; `null` la adrese proprii sau la o țintă ștearsă. */
  targetLabel: string | null;
  /** Adresa din vitrină; `null` = elementul nu se arată («țintă lipsă»). */
  href: string | null;
  missing: boolean;
  children: MenuItemView[];
}

export interface MenuView {
  key: MenuKey;
  maxDepth: number;
  items: MenuItemView[];
}

interface Row {
  id: string;
  parentId: string | null;
  position: number;
  label: string;
  linkType: string;
  targetId: string | null;
  url: string | null;
  openInNewTab: boolean;
  hidden: boolean;
}

/** Rutele funcțiilor opționale: o adresă proprie spre ele nu se desenează cât flag-ul lor e oprit. */
const FEATURE_PATHS = [
  ["/blog", "blog"],
  ["/intrebari-frecvente", "faq"],
  ["/lucrari", "portfolio"],
] as const;

function offFeatureUrl(url: string, on: ReadonlySet<string>): boolean {
  const path = url.split(/[?#]/)[0] ?? "";
  return FEATURE_PATHS.some(
    ([route, flag]) => !on.has(flag) && (path === route || path.startsWith(`${route}/`)),
  );
}

function view(
  row: Row,
  targets: ReadonlyMap<string, TargetInfo>,
  on: ReadonlySet<string>,
): MenuItemView {
  const linkType = row.linkType as MenuLinkType;
  const target =
    linkType !== "url" && row.targetId
      ? targets.get(targetKey({ linkType, targetId: row.targetId }))
      : undefined;
  // o adresă proprie se verifică și la citire: un rând scris direct în bază nu produce o legătură periculoasă
  const own = row.url && isSafeLink(row.url) && !offFeatureUrl(row.url, on) ? row.url : null;
  const href = linkType === "url" ? own : (target?.href ?? null);
  return {
    id: row.id,
    label: row.label,
    linkType,
    targetId: row.targetId,
    url: row.url,
    openInNewTab: row.openInNewTab,
    hidden: row.hidden,
    targetLabel: target?.label ?? null,
    href,
    missing: href === null,
    children: [],
  };
}

async function enabledFeatures(db: Db): Promise<Set<string>> {
  const rows = await db.featureFlag.findMany({
    where: { key: { in: FEATURE_PATHS.map(([, flag]) => flag) }, enabled: true },
    select: { key: true },
  });
  return new Set(rows.map((row) => row.key));
}

/** Cele trei meniuri, în ordinea din `MENU_KEYS`. Un meniu fără rând în bază primește legăturile implicite. */
export async function readMenus(db: Db): Promise<MenuView[]> {
  const menus = await db.menu.findMany({
    include: { items: { orderBy: [{ position: "asc" }, { id: "asc" }] } },
  });
  const refs: TargetRef[] = menus.flatMap((menu) =>
    menu.items.flatMap((item) =>
      item.linkType !== "url" && item.targetId
        ? [{ linkType: item.linkType as MenuLinkType, targetId: item.targetId }]
        : [],
    ),
  );
  const targets = await resolveTargets(db, refs);
  const on = await enabledFeatures(db);
  return MENU_KEYS.map((key) => {
    const menu = menus.find((m) => m.key === key);
    if (!menu) return { key, maxDepth: MENU_DEFAULT_DEPTH[key], items: defaultItems(key) };
    const nodes = new Map(menu.items.map((row) => [row.id, view(row, targets, on)]));
    const roots: MenuItemView[] = [];
    for (const row of menu.items) {
      const node = nodes.get(row.id) as MenuItemView;
      if (row.parentId === null) roots.push(node);
      else nodes.get(row.parentId)?.children.push(node);
    }
    return { key, maxDepth: menu.maxDepth, items: roots };
  });
}

/** Elementele din ciorna magazinului, cu adresele rezolvate acum (previzualizarea din editor). */
export async function viewDraftItems(db: Db, items: readonly DraftItem[]): Promise<MenuItemView[]> {
  const all: DraftItem[] = [];
  const collect = (list: readonly DraftItem[]): void =>
    list.forEach((item) => {
      all.push(item);
      collect(item.children);
    });
  collect(items);
  const targets = await resolveTargets(
    db,
    all.flatMap((item) =>
      item.linkType !== "url" && item.targetId
        ? [{ linkType: item.linkType, targetId: item.targetId }]
        : [],
    ),
  );
  const on = await enabledFeatures(db);
  const build = (list: readonly DraftItem[], at: string): MenuItemView[] =>
    list.map((item, index) => ({
      ...view({ ...item, id: `${at}-${index}`, parentId: null, position: index }, targets, on),
      children: build(item.children, `${at}-${index}`),
    }));
  return build(items, "ciorna");
}

export function defaultItems(key: MenuKey): MenuItemView[] {
  return DEFAULT_MENU_ITEMS[key].map((item, index) => ({
    id: `${key}-${index}`,
    label: item.label,
    linkType: "url",
    targetId: null,
    url: item.url,
    openInNewTab: false,
    hidden: false,
    targetLabel: null,
    href: item.url,
    missing: false,
    children: [],
  }));
}

export interface PublicMenuItem {
  id: string;
  label: string;
  href: string;
  external: boolean;
  openInNewTab: boolean;
  children: PublicMenuItem[];
}

/** Ce primește vitrina: doar elementele cu o adresă care există acum. */
export function publicItems(items: readonly MenuItemView[]): PublicMenuItem[] {
  return items.flatMap((item) =>
    item.href === null || item.hidden
      ? []
      : [
          {
            id: item.id,
            label: item.label,
            href: item.href,
            external: isExternalHttps(item.href),
            openInNewTab: item.openInNewTab,
            children: publicItems(item.children),
          },
        ],
  );
}
