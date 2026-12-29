import { createHash } from "node:crypto";
import type { Prisma } from "@ecom/db";
import { z } from "zod";
import type { Db } from "../db-tx";
import { rawMediaIds } from "./blocks/content";
import { BLOCK_DEFINITIONS, type Block } from "./blocks/definitions";
import type { FieldSpec, MediaFieldValue } from "./blocks/fields";
import {
  PAGE_PLACEMENTS,
  PAGE_SEO_DESCRIPTION_MAX,
  PAGE_SEO_TITLE_MAX,
  PAGE_TITLE_MAX,
} from "./constants";
import { cmsValidationError, type CmsIssue } from "./errors";

/** Ajutoarele serviciului paginilor: validarea la margine, imaginile folosite și legăturile cu biblioteca media. */

const title = z
  .string({ error: "Titlul este obligatoriu." })
  .trim()
  .min(1, { error: "Titlul este obligatoriu." })
  .max(PAGE_TITLE_MAX, { error: `Titlul are cel mult ${PAGE_TITLE_MAX} de caractere.` });

/** Gol sau doar spații = lipsă. */
const optional = (max: number) =>
  z
    .string({ error: "Valoare invalidă." })
    .trim()
    .max(max, { error: `Cel mult ${max} de caractere.` })
    .transform((value) => (value === "" ? null : value));

const templateId = z.string({ error: "Alege un șablon." }).max(40, { error: "Alege un șablon." });

export const createPageSchema = z.object({
  title,
  slug: z.string({ error: "Adresa este obligatorie." }),
  /** Lipsă sau gol = pagină goală. */
  templateId: templateId.optional(),
});

/** Amprenta ciornei de la care a plecat cel care scrie: altă amprentă în bază = cineva a schimbat pagina între timp. */
const baseStamp = z.string({ error: "Valoare invalidă." }).min(1).max(80);

export const applyTemplateSchema = z.object({ templateId, baseStamp: baseStamp.optional() });

/** Editorul de pe pagină schimbă doar secțiunile (și, opțional, titlul) și spune mereu de la ce variantă a plecat. */
export const saveBlocksSchema = z.object({
  blocks: z.unknown(),
  title: title.optional(),
  baseStamp: z.string({ error: "Reîncarcă pagina și încearcă din nou." }).min(1).max(80),
});

export const stampSchema = z.object({ baseStamp: baseStamp.optional() });

export const restoreSchema = z.object({
  number: z.number({ error: "Alege varianta." }).int().positive(),
  baseStamp: baseStamp.optional(),
});

export const draftSchema = z.object({
  title,
  slug: z.string({ error: "Adresa este obligatorie." }).optional(),
  seoTitle: optional(PAGE_SEO_TITLE_MAX),
  seoDescription: optional(PAGE_SEO_DESCRIPTION_MAX),
  noindex: z.boolean({ error: "Valoare invalidă." }),
  /** Lipsă = rămâne cum e; `null` = pagina e la adresa ei. */
  placement: z.enum(PAGE_PLACEMENTS, { error: "Alege unde se afișează pagina." }).nullish(),
  blocks: z.unknown(),
  baseStamp: baseStamp.optional(),
});

export function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  throw cmsValidationError(
    result.error.issues.map((issue) => ({
      path: issue.path.map(String).join("."),
      message: issue.message,
    })),
  );
}

/** JSON cu cheile ordonate: două conținuturi sunt «la fel» indiferent de ordinea în care le întoarce baza. */
export function canonicalJson(value: unknown): string {
  return JSON.stringify(value, (_key, node: unknown) =>
    typeof node === "object" && node !== null && !Array.isArray(node)
      ? Object.fromEntries(Object.entries(node).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : node,
  );
}

/** Amprenta a tot ce se editează la o pagină (ciorna). */
export function pageStamp(row: {
  title: string;
  slug: string | null;
  seoTitle: string | null;
  seoDescription: string | null;
  noindex: boolean;
  placement: string | null;
  draftContent: unknown;
}): string {
  const { title, slug, seoTitle, seoDescription, noindex, placement, draftContent } = row;
  return createHash("sha256")
    .update(
      canonicalJson({ title, slug, seoTitle, seoDescription, noindex, placement, draftContent }),
    )
    .digest("base64url");
}

/** Locul fiecărei imagini din blocuri, ca o problemă să ajungă la câmpul ei. */
function mediaPlaces(blocks: readonly Block[]): { mediaId: string; path: string }[] {
  const places: { mediaId: string; path: string }[] = [];
  const walk = (fields: readonly FieldSpec[], data: Record<string, unknown>, at: string): void => {
    for (const field of fields) {
      const value = data[field.name];
      if (field.kind === "media") {
        const media = value as MediaFieldValue | null;
        if (media) places.push({ mediaId: media.mediaId, path: `${at}.${field.name}` });
      } else if (field.kind === "items" && Array.isArray(value)) {
        value.forEach((item, index) =>
          walk(field.fields, item as Record<string, unknown>, `${at}.${field.name}.${index}`),
        );
      }
    }
  };
  blocks.forEach((block, index) =>
    walk(BLOCK_DEFINITIONS[block.type].fields, block.data, `blocks.${index}.data`),
  );
  return places;
}

/** Fiecare imagine folosită există în bibliotecă, este imagine și nu a eșuat la procesare. */
export async function assertMediaUsable(db: Db, blocks: readonly Block[]): Promise<void> {
  const places = mediaPlaces(blocks);
  if (places.length === 0) return;
  const rows = await db.media.findMany({
    where: {
      id: { in: places.map((p) => p.mediaId) },
      mime: { startsWith: "image/" },
      status: { not: "failed" },
    },
    select: { id: true },
  });
  const usable = new Set(rows.map((row) => row.id));
  const issues: CmsIssue[] = places
    .filter((place) => !usable.has(place.mediaId))
    .map((place) => ({
      path: place.path,
      message:
        "Imaginea aleasă nu mai există sau nu poate fi folosită. Alege alta din biblioteca media.",
    }));
  if (issues.length > 0) throw cmsValidationError(issues);
}

/**
 * Legăturile paginii cu biblioteca media devin exact reuniunea imaginilor din ciornă și din varianta publicată (pe ele stă
 * refuzul ștergerii). Se citesc brut, ca nici un bloc care nu mai trece validarea să nu elibereze fișierul lui.
 */
export async function syncPageMedia(tx: Prisma.TransactionClient, pageId: string): Promise<number> {
  const page = await tx.page.findUniqueOrThrow({
    where: { id: pageId },
    select: { draftContent: true, publishedContent: true },
  });
  const wanted = [
    ...new Set([...rawMediaIds(page.draftContent), ...rawMediaIds(page.publishedContent)]),
  ];
  const existing = wanted.length
    ? (await tx.media.findMany({ where: { id: { in: wanted } }, select: { id: true } })).map(
        (row) => row.id,
      )
    : [];
  await tx.pageMedia.deleteMany({
    where: { pageId, ...(existing.length > 0 && { mediaId: { notIn: existing } }) },
  });
  if (existing.length > 0) {
    await tx.pageMedia.createMany({
      data: existing.map((mediaId) => ({ pageId, mediaId })),
      skipDuplicates: true,
    });
  }
  return existing.length;
}
