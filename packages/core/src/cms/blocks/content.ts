import { ValidationError } from "@ecom/shared";
import { CMS_TEXT_TOKENS } from "@ecom/shared/cms-texts-ro";
import { sanitizeDescription } from "../../catalog/rich-text/description";
import { MAX_BLOCKS_PER_PAGE, MAX_CONTENT_CHARS } from "../constants";
import { cmsValidationError, type CmsIssue } from "../errors";
import { LINK_MESSAGE } from "../links";
import { readBlockStyle } from "./appearance";
import { BLOCK_DEFINITIONS, isBlockType, type Block } from "./definitions";
import type { FieldSpec, MediaFieldValue } from "./fields";
import { hasForbiddenLink, unwrapForbiddenLinks } from "./rich-links";

/** Id-ul unui bloc: stabil cât trăiește blocul (cheie de listă în editor și în pagină). */
const BLOCK_ID = /^[a-z0-9]{6,40}$/;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * HTML-ul blocului «Text liber», aceeași curățare la scriere și la afișare: sanitizatorul comun al descrierilor (aceeași
 * listă albă), fără nicio imagine (setul de fișiere permise e gol), apoi doar legături «https://» sau căi interne.
 * Rezultatul gol se păstrează ca șir gol.
 */
export function sanitizeBlockHtml(html: string): string {
  const clean = sanitizeDescription(html, { allowedMediaIds: new Set() }).html ?? "";
  return unwrapForbiddenLinks(clean);
}

type Parsed = { ok: true; block: Block } | { ok: false; issues: CmsIssue[] };

/** `strict` = la scriere: o legătură nepermisă refuză blocul; la citire, ea devine doar text. */
function parseBlock(input: unknown, index: number, strict: boolean): Parsed {
  const at = `blocks.${index}`;
  const fail = (path: string, message: string): Parsed => ({
    ok: false,
    issues: [{ path, message }],
  });
  if (!isRecord(input)) return fail(at, "Bloc invalid.");
  const { id, type, data } = input;
  if (typeof id !== "string" || !BLOCK_ID.test(id))
    return fail(`${at}.id`, "Bloc fără identificator valid.");
  if (!isBlockType(type)) return fail(`${at}.type`, "Tip de bloc necunoscut.");
  const result = BLOCK_DEFINITIONS[type].schema.safeParse(data);
  if (!result.success) {
    return {
      ok: false,
      issues: result.error.issues.map((issue) => ({
        path: [at, "data", ...issue.path.map(String)].join("."),
        message: issue.code === "unrecognized_keys" ? "Câmp necunoscut în bloc." : issue.message,
      })),
    };
  }
  const appearance = readBlockStyle(type, input["style"]);
  if (strict && appearance.rejected.length > 0) {
    return fail(`${at}.style`, "Aspectul ales nu există pentru această secțiune.");
  }
  const block = {
    id,
    type,
    data: result.data,
    ...(appearance.style && { style: appearance.style }),
    ...(input["hidden"] === true && { hidden: true as const }),
  } as Block;
  if (block.type === "richText") {
    try {
      if (strict && hasForbiddenLink(block.data.html)) return fail(`${at}.data.html`, LINK_MESSAGE);
      block.data = { html: sanitizeBlockHtml(block.data.html) };
    } catch (error) {
      if (!(error instanceof ValidationError)) throw error;
      return fail(`${at}.data.html`, error.message);
    }
  }
  return { ok: true, block };
}

/**
 * Lista de blocuri primită la SCRIERE: fiecare bloc se validează cu schema tipului lui, HTML-ul se sanitizează, iar orice
 * problemă oprește scrierea, cu mesajele la câmpuri.
 */
export function normalizeBlocks(input: unknown): Block[] {
  if (!Array.isArray(input))
    throw cmsValidationError([{ path: "blocks", message: "Lista de blocuri lipsește." }]);
  if (input.length > MAX_BLOCKS_PER_PAGE) {
    throw cmsValidationError([
      {
        path: "blocks",
        message: `O pagină poate avea cel mult ${MAX_BLOCKS_PER_PAGE} de blocuri.`,
      },
    ]);
  }
  const blocks: Block[] = [];
  const issues: CmsIssue[] = [];
  const ids = new Set<string>();
  input.forEach((item, index) => {
    const parsed = parseBlock(item, index, true);
    if (!parsed.ok) {
      issues.push(...parsed.issues);
      return;
    }
    if (ids.has(parsed.block.id)) {
      issues.push({
        path: `blocks.${index}.id`,
        message: "Două blocuri au același identificator.",
      });
    }
    ids.add(parsed.block.id);
    blocks.push(parsed.block);
  });
  if (issues.length > 0) throw cmsValidationError(issues);
  if (JSON.stringify(blocks).length > MAX_CONTENT_CHARS) {
    throw cmsValidationError([
      {
        path: "blocks",
        message: "Conținutul paginii este prea mare. Împarte-l pe mai multe pagini.",
      },
    ]);
  }
  return blocks;
}

/**
 * Ce se arată vizitatorului: fără blocurile ascunse și fără elementele ascunse din liste. Se aplică la citirea publică și
 * în previzualizare; editorul și legăturile cu biblioteca media lucrează pe lista întreagă.
 */
export function visibleBlocks(blocks: readonly Block[]): Block[] {
  return blocks.flatMap((block) => {
    if (block.hidden) return [];
    const data = block.data as Record<string, unknown>;
    let next = data;
    for (const field of BLOCK_DEFINITIONS[block.type].fields as readonly FieldSpec[]) {
      const value = data[field.name];
      if (field.kind !== "items" || !Array.isArray(value)) continue;
      const shown = value.filter((item) => !(isRecord(item) && item["hidden"] === true));
      if (shown.length !== value.length) next = { ...next, [field.name]: shown };
    }
    return [next === data ? block : ({ ...block, data: next } as Block)];
  });
}

export interface SkippedBlock {
  index: number;
  type: string;
}

/**
 * Lista de blocuri citită din bază: un bloc invalid sau de tip necunoscut se SARE (apelantul îl notează în log), iar restul
 * paginii rămâne. Nu aruncă niciodată pentru conținut stricat.
 */
export function parseStoredBlocks(value: unknown): { blocks: Block[]; skipped: SkippedBlock[] } {
  const blocks: Block[] = [];
  const skipped: SkippedBlock[] = [];
  if (!Array.isArray(value)) {
    return {
      blocks,
      skipped: value === null || value === undefined ? [] : [{ index: -1, type: "?" }],
    };
  }
  const ids = new Set<string>();
  value.slice(0, MAX_BLOCKS_PER_PAGE).forEach((item, index) => {
    let parsed: Parsed;
    try {
      parsed = parseBlock(item, index, false);
    } catch {
      parsed = { ok: false, issues: [] };
    }
    if (parsed.ok && !ids.has(parsed.block.id)) {
      ids.add(parsed.block.id);
      blocks.push(parsed.block);
      return;
    }
    const type =
      isRecord(item) && typeof item["type"] === "string" ? item["type"].slice(0, 40) : "?";
    skipped.push({ index, type });
  });
  return { blocks, skipped };
}

function collectMedia(
  fields: readonly FieldSpec[],
  data: Record<string, unknown>,
  into: Set<string>,
): void {
  for (const field of fields) {
    const value = data[field.name];
    if (field.kind === "media") {
      const media = value as MediaFieldValue | null | undefined;
      if (media) into.add(media.mediaId);
    } else if (field.kind === "items" && Array.isArray(value)) {
      for (const item of value) {
        if (isRecord(item)) collectMedia(field.fields, item, into);
      }
    }
  }
}

/** Fișierele media folosite de blocuri (din câmpurile de tip `media`, la orice adâncime), fără dubluri. */
export function blockMediaIds(blocks: readonly Block[]): string[] {
  const ids = new Set<string>();
  for (const block of blocks) collectMedia(BLOCK_DEFINITIONS[block.type].fields, block.data, ids);
  return [...ids].sort();
}

/**
 * Referințele de media dintr-o listă de blocuri BRUTĂ (din bază), inclusiv din blocuri care nu mai trec validarea: la
 * ținerea la zi a legăturilor nu vrem să eliberăm un fișier doar pentru că un bloc nu se mai citește.
 */
export function rawMediaIds(value: unknown): string[] {
  const ids = new Set<string>();
  const walk = (node: unknown, depth: number): void => {
    if (depth > 8) return;
    if (Array.isArray(node)) node.forEach((item) => walk(item, depth + 1));
    else if (isRecord(node)) {
      if (typeof node["mediaId"] === "string") ids.add(node["mediaId"]);
      Object.values(node).forEach((item) => walk(item, depth + 1));
    }
  };
  walk(value, 0);
  return [...ids].sort();
}

/** Un bloc nou, cu valorile de pornire ale tipului lui. */
export function createDefaultBlockData(type: Block["type"]): unknown {
  return BLOCK_DEFINITIONS[type].defaults();
}

/** `{magazin}` și `{slogan}` din textele scrise de administrator, înlocuite cu valorile din setări. */
export function applyTextTokens(
  value: string,
  values: { storeName: string; tagline: string },
): string {
  // funcție în loc de șir de înlocuire: «$&» dintr-un nume de magazin rămâne text, nu e interpretat
  return value
    .replaceAll(CMS_TEXT_TOKENS.store, () => values.storeName)
    .replaceAll(CMS_TEXT_TOKENS.tagline, () => values.tagline)
    .trim();
}
