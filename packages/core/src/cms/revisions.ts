import type { Prisma } from "@ecom/db";
import type { Db } from "../db-tx";
import { rawMediaIds } from "./blocks/content";
import { BLOCK_DEFINITIONS, isBlockType } from "./blocks/definitions";
import type { FieldSpec, MediaFieldValue } from "./blocks/fields";
import { canonicalJson } from "./page-support";

/**
 * Variantele publicate ale unui conținut editabil pe site. Azi doar paginile (`scope = "page"`); meniul, antetul și subsolul
 * pot folosi aceleași funcții cu alt `scope`. Se păstrează ultimele `REVISIONS_KEPT` pe conținut.
 */
export const REVISIONS_KEPT = 20;
export const PAGE_SCOPE = "page";

export interface PageSnapshot {
  title: string;
  slug: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  noindex: boolean;
  placement: string | null;
  blocks: unknown[];
  /** numele fișierelor folosite, ca o fotografie ștearsă între timp să poată fi numită */
  media: Record<string, string>;
}

export interface RevisionRecord {
  number: number;
  publishedAt: Date;
  authorName: string | null;
  snapshot: PageSnapshot;
}

export async function mediaNames(db: Db, content: unknown): Promise<Record<string, string>> {
  const ids = rawMediaIds(content);
  if (ids.length === 0) return {};
  const rows = await db.media.findMany({
    where: { id: { in: ids } },
    select: { id: true, originalName: true },
  });
  return Object.fromEntries(rows.map((row) => [row.id, row.originalName]));
}

/** Ce face două variante «la fel» pentru cine le publică: conținutul, nu numele fișierelor. */
const sameContent = (a: PageSnapshot, b: PageSnapshot): boolean =>
  canonicalJson({ ...a, media: null }) === canonicalJson({ ...b, media: null });

/**
 * Adaugă o variantă (dacă diferă de ultima, după `same`) și șterge ce trece de limită. Se apelează în tranzacția publicării.
 */
export async function addRevision<T>(
  tx: Prisma.TransactionClient,
  where: { scope: string; entityId: string },
  full: T,
  same: (last: T, next: T) => boolean,
  by: { authorId: string | null; publishedAt: Date },
): Promise<void> {
  const last = await tx.contentRevision.findFirst({ where, orderBy: { number: "desc" } });
  if (last && same(last.snapshot as unknown as T, full)) return;
  await tx.contentRevision.create({
    data: {
      ...where,
      snapshot: full as unknown as Prisma.InputJsonValue,
      authorId: by.authorId,
      publishedAt: by.publishedAt,
    },
  });
  const old = await tx.contentRevision.findMany({
    where,
    orderBy: { number: "desc" },
    skip: REVISIONS_KEPT,
    select: { id: true },
  });
  if (old.length > 0) {
    await tx.contentRevision.deleteMany({ where: { id: { in: old.map((row) => row.id) } } });
  }
}

/** Varianta unei pagini. */
export async function recordRevision(
  tx: Prisma.TransactionClient,
  entityId: string,
  snapshot: Omit<PageSnapshot, "media">,
  by: { authorId: string | null; publishedAt: Date },
): Promise<void> {
  const full: PageSnapshot = { ...snapshot, media: await mediaNames(tx, snapshot.blocks) };
  await addRevision(tx, { scope: PAGE_SCOPE, entityId }, full, sameContent, by);
}

export const hasRevisions = async (db: Db, entityId: string): Promise<boolean> =>
  (await db.contentRevision.count({ where: { scope: PAGE_SCOPE, entityId } })) > 0;

export const deleteRevisions = async (db: Db, entityId: string): Promise<void> => {
  await db.contentRevision.deleteMany({ where: { scope: PAGE_SCOPE, entityId } });
};

const record = (row: {
  number: number;
  publishedAt: Date;
  author: { name: string } | null;
  snapshot: unknown;
}): RevisionRecord => ({
  number: row.number,
  publishedAt: row.publishedAt,
  authorName: row.author?.name ?? null,
  snapshot: row.snapshot as PageSnapshot,
});

/** Cele mai noi întâi. */
export async function listRevisions(db: Db, entityId: string): Promise<RevisionRecord[]> {
  const rows = await db.contentRevision.findMany({
    where: { scope: PAGE_SCOPE, entityId },
    orderBy: { number: "desc" },
    take: REVISIONS_KEPT,
    include: { author: { select: { name: true } } },
  });
  return rows.map(record);
}

export async function readRevision(
  db: Db,
  entityId: string,
  number: number,
): Promise<RevisionRecord | null> {
  const row = await db.contentRevision.findFirst({
    where: { scope: PAGE_SCOPE, entityId, number },
    include: { author: { select: { name: true } } },
  });
  return row ? record(row) : null;
}

/** Fișierele din blocuri care nu mai pot fi arătate (șterse sau cu procesare eșuată). */
export async function unusableMedia(db: Db, blocks: unknown): Promise<Set<string>> {
  const ids = rawMediaIds(blocks);
  if (ids.length === 0) return new Set();
  const rows = await db.media.findMany({
    where: { id: { in: ids }, mime: { startsWith: "image/" }, status: { not: "failed" } },
    select: { id: true },
  });
  const usable = new Set(rows.map((row) => row.id));
  return new Set(ids.filter((id) => !usable.has(id)));
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Blocurile fără fotografiile lipsă (câmpul rămâne gol), plus care tip de secțiune avea fiecare fișier. */
export function withoutMedia(
  blocks: readonly unknown[],
  lost: ReadonlySet<string>,
): { blocks: unknown[]; removed: { blockType: string; mediaId: string }[] } {
  const removed: { blockType: string; mediaId: string }[] = [];
  const clean = (
    fields: readonly FieldSpec[],
    data: Record<string, unknown>,
    blockType: string,
  ): Record<string, unknown> => {
    const next = { ...data };
    for (const field of fields) {
      const value = next[field.name];
      if (field.kind === "media") {
        const media = value as MediaFieldValue | null | undefined;
        if (media && lost.has(media.mediaId)) {
          removed.push({ blockType, mediaId: media.mediaId });
          next[field.name] = null;
        }
      } else if (field.kind === "items" && Array.isArray(value)) {
        next[field.name] = value.map((item) =>
          isRecord(item) ? clean(field.fields, item, blockType) : item,
        );
      }
    }
    return next;
  };
  return {
    blocks: blocks.map((block) => {
      if (!isRecord(block) || !isBlockType(block["type"]) || !isRecord(block["data"])) return block;
      const type = block["type"];
      return { ...block, data: clean(BLOCK_DEFINITIONS[type].fields, block["data"], type) };
    }),
    removed,
  };
}
