import type { Prisma } from "@ecom/db";
import { parseStoredBlocks, rawMediaIds } from "../cms/blocks/content";
import type { MenuKey } from "../cms/constants";
import type { MenuItemView } from "../cms/menu-read";
import type { MenuService } from "../cms/menu-service";
import { resolveTargets, targetKey, type TargetRef } from "../cms/menu-targets";
import type { PageService } from "../cms/page-service";
import { canonicalJson } from "../cms/page-support";
import type { Db } from "../db-tx";
import type { PermissionSubject } from "../rbac/can";
import type { SavedMenuItem, SavedPage } from "./state-schema";

/**
 * Citirea și punerea la loc a paginilor și meniurilor, pentru schimbarea între aspectul standard și kit. Scrierile trec prin
 * serviciile de conținut (permisiuni, validare, audit, cache). Ce nu mai există între timp (o fotografie ștearsă, o țintă de
 * meniu dispărută) se scoate, nu blochează revenirea.
 */

type PageRow = Prisma.PageGetPayload<Record<string, never>>;
type Pages = Pick<PageService, "get" | "saveDraft" | "publish">;

const blocksOf = (content: unknown): unknown[] => (Array.isArray(content) ? content : []);

export const readPage = (row: PageRow): SavedPage => ({
  title: row.title,
  seoTitle: row.seoTitle ?? "",
  seoDescription: row.seoDescription ?? "",
  noindex: row.noindex,
  blocks: blocksOf(row.draftContent),
  published:
    row.status === "published"
      ? {
          title: row.publishedTitle ?? row.title,
          seoTitle: row.publishedSeoTitle ?? "",
          seoDescription: row.publishedSeoDescription ?? "",
          noindex: row.publishedNoindex ?? false,
          blocks: blocksOf(row.publishedContent),
        }
      : null,
});

export const hasPendingChanges = ({ published, ...draft }: SavedPage): boolean =>
  published !== null && canonicalJson(draft) !== canonicalJson(published);

/** Blocurile care se mai pot scrie: cele de necitit ies, iar fișierele dispărute devin «fără imagine». */
async function usableBlocks(db: Db, blocks: unknown[]) {
  const ids = rawMediaIds(blocks);
  const found = ids.length
    ? await db.media.findMany({
        where: { id: { in: ids }, mime: { startsWith: "image/" }, status: { not: "failed" } },
        select: { id: true },
      })
    : [];
  const kept = new Set(found.map((row) => row.id));
  const clean = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(clean);
    if (typeof node !== "object" || node === null) return node;
    const media = (node as { mediaId?: unknown }).mediaId;
    if (typeof media === "string" && !kept.has(media)) return null;
    return Object.fromEntries(Object.entries(node).map(([key, value]) => [key, clean(value)]));
  };
  return parseStoredBlocks(clean(blocks)).blocks;
}

/** Pune pagina cum a fost: întâi ce vedeau vizitatorii (publicat), apoi ciorna, dacă era diferită. */
export async function restorePage(
  { db, pages }: { db: Db; pages: Pages },
  subject: PermissionSubject,
  id: string,
  saved: SavedPage,
): Promise<void> {
  const { slug } = await pages.get(subject, id);
  const write = async ({ blocks, ...fields }: NonNullable<SavedPage["published"]>) =>
    pages.saveDraft(subject, id, {
      ...fields,
      ...(slug !== null && { slug }),
      blocks: await usableBlocks(db, blocks),
    });
  const { published, ...draft } = saved;
  if (published) {
    await write(published);
    await pages.publish(subject, id);
  }
  if (!published || hasPendingChanges(saved)) await write(draft);
}

const toSaved = (items: readonly MenuItemView[]): SavedMenuItem[] =>
  items.map((item) => ({
    label: item.label,
    linkType: item.linkType,
    targetId: item.targetId,
    url: item.url,
    openInNewTab: item.openInNewTab,
    children: toSaved(item.children),
  }));

export async function readMenu(
  menus: Pick<MenuService, "list">,
  subject: PermissionSubject,
  key: MenuKey,
): Promise<SavedMenuItem[]> {
  const list = await menus.list(subject);
  return toSaved(list.find((menu) => menu.key === key)?.items ?? []);
}

export async function restoreMenu(
  { db, menus }: { db: Db; menus: Pick<MenuService, "save"> },
  subject: PermissionSubject,
  key: MenuKey,
  items: readonly SavedMenuItem[],
): Promise<void> {
  const refs = (list: readonly SavedMenuItem[]): TargetRef[] =>
    list.flatMap((item) => [
      ...(item.linkType !== "url" && item.targetId
        ? [{ linkType: item.linkType, targetId: item.targetId } as TargetRef]
        : []),
      ...refs(item.children),
    ]);
  const found = await resolveTargets(db, refs(items));
  const alive = (list: readonly SavedMenuItem[]): SavedMenuItem[] =>
    list
      .filter(
        (item) =>
          item.linkType === "url" ||
          found.has(targetKey({ linkType: item.linkType, targetId: item.targetId } as TargetRef)),
      )
      .map((item) => ({ ...item, children: alive(item.children) }));
  await menus.save(subject, key, alive(items));
}
