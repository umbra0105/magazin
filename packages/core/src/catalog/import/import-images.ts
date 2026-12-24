import { createHash } from "node:crypto";
import { IMAGE_URL_REJECTION_MESSAGES, checkImageUrl, parseImageUrl } from "../../media/image-url";
import { restoreCell } from "./cell-safety";
import type { ImportFieldKey } from "./import-fields";
import type { ParsedTable } from "./import-file";
import type { WooImagePlan, WooImagePolicy } from "./woo/woo-types";

/**
 * Pozele din linkuri, la verificarea unui import (FĂRĂ nicio cerere în rețea), comune importului WooCommerce (coloana
 * «Imagini») și importului obișnuit (cele trei coloane de poze). Aceleași reguli pentru amândouă: https, port, fără IP,
 * domeniile permise, plafoane pe produs și pe import. Un link respins apare în raport cu motivul, FĂRĂ adresa completă.
 */

/** Motivele respingerii unei imagini la verificare (fără rețea), în română. */
export const IMPORT_IMAGE_MESSAGES: Readonly<Record<string, string>> = {
  ...IMAGE_URL_REJECTION_MESSAGES,
  too_many_for_product: "prea multe imagini pe produs",
  too_many_for_import: "prea multe imagini în import",
};

/** Coloanele de poze din importul obișnuit, în ordinea în care se atașează (prima = principală). */
export const IMAGE_FIELD_KEYS = [
  "imageMain",
  "image2",
  "image3",
] as const satisfies readonly ImportFieldKey[];
export type ImageFieldKey = (typeof IMAGE_FIELD_KEYS)[number];
export const isImageFieldKey = (key: ImportFieldKey): key is ImageFieldKey =>
  (IMAGE_FIELD_KEYS as readonly ImportFieldKey[]).includes(key);

const sha256Hex = (value: string): string => createHash("sha256").update(value).digest("hex");

export function emptyImagePlan(enabled: boolean): WooImagePlan {
  return {
    enabled,
    tasks: [],
    issues: [],
    stats: {
      total: 0,
      accepted: 0,
      rejected: 0,
      alreadyInLibrary: 0,
      alreadyAttached: 0,
      ignoredOnVariations: 0,
      byHost: {},
      rejectedByReason: {},
    },
  };
}

/** Ce s-a strâns deja pentru un produs (rânduri de variante ale aceluiași produs împart starea). */
export interface ProductImageState {
  seen: Set<string>;
  accepted: number;
}
export const newProductImageState = (): ProductImageState => ({ seen: new Set(), accepted: 0 });

export interface ImageLinkContext {
  policy: WooImagePolicy;
  /** Fișierele deja aduse, după hash-ul adresei sursă. */
  mediaBySourceHash: ReadonlyMap<string, string>;
  /** Fișierele deja atașate produsului existent. */
  attached: ReadonlySet<string> | undefined;
}

/** Linkurile unui produs: fiecare se verifică; cele acceptate devin sarcini pentru fundal. */
export function planImageLinks(
  links: readonly { raw: string; label: string; position: number }[],
  target: { row: number; sku: string },
  state: ProductImageState,
  plan: WooImagePlan,
  context: ImageLinkContext,
  warn: (text: string) => void,
): void {
  const { policy } = context;
  const stats = plan.stats;
  const reject = (reason: string, host: string | null, link: (typeof links)[number]): void => {
    stats.rejected += 1;
    stats.rejectedByReason[reason] = (stats.rejectedByReason[reason] ?? 0) + 1;
    plan.issues.push({
      row: target.row,
      sku: target.sku,
      position: link.position,
      host,
      reason,
      rawHash: sha256Hex(link.raw),
    });
    // lista goală de domenii se spune o singură dată (mesaj de fișier), nu pe fiecare imagine
    if (reason !== "no_hosts_configured") {
      warn(
        `${link.label}${host ? ` (${host})` : ""}: ${IMPORT_IMAGE_MESSAGES[reason] ?? "adresă respinsă"}`,
      );
    }
  };
  for (const link of links) {
    stats.total += 1;
    if (state.accepted >= policy.maxImagesPerProduct) {
      reject("too_many_for_product", null, link);
      continue;
    }
    if (stats.accepted >= policy.maxImagesPerImport) {
      reject("too_many_for_import", null, link);
      continue;
    }
    const check = checkImageUrl(link.raw, policy);
    if (!check.ok) {
      reject(check.reason, check.host, link);
      continue;
    }
    if (state.seen.has(check.sourceHash)) continue; // aceeași adresă de două ori pe produs: o singură dată
    state.seen.add(check.sourceHash);
    stats.accepted += 1;
    stats.byHost[check.host] = (stats.byHost[check.host] ?? 0) + 1;
    const mediaId = context.mediaBySourceHash.get(check.sourceHash);
    if (mediaId && context.attached?.has(mediaId)) {
      stats.alreadyAttached += 1; // deja în produs: nimic de făcut
    } else {
      if (mediaId) stats.alreadyInLibrary += 1;
      plan.tasks.push({
        row: target.row,
        sku: target.sku,
        position: state.accepted,
        url: check.href,
        sourceHash: check.sourceHash,
        host: check.host,
      });
    }
    state.accepted += 1;
  }
}

/** Ce trebuie să afle importul obișnuit din baza de date și din setări, ca să planifice pozele. */
export interface ImageImportContext {
  /** `null` = contul nu are drept asupra bibliotecii media: produsele se importă, pozele nu. */
  policy: WooImagePolicy | null;
  mediaBySourceHash: ReadonlyMap<string, string>;
  /** Pe produs existent: fișierele lui. */
  productMedia: ReadonlyMap<string, ReadonlySet<string>>;
}

const imageColumns = (columns: readonly (ImportFieldKey | null)[]) =>
  IMAGE_FIELD_KEYS.map((key) => ({ key, column: columns.indexOf(key) })).filter(
    (c) => c.column >= 0,
  );

/** Valoarea unei celule de poză (fără apostroful pus de export). */
export function imageCells(
  cells: readonly string[],
  columns: readonly (ImportFieldKey | null)[],
): { key: ImageFieldKey; raw: string }[] {
  const out: { key: ImageFieldKey; raw: string }[] = [];
  for (const { key, column } of imageColumns(columns)) {
    const raw = (cells[column] ?? "").trim();
    if (raw !== "") out.push({ key, raw: restoreCell(raw) ?? raw });
  }
  return out;
}

/** SKU-urile cu poze și hash-urile linkurilor lor, ca să se caute în catalog și în bibliotecă doar ce trebuie. */
export function collectImageLinks(
  table: ParsedTable,
  mapping: { columns: readonly (ImportFieldKey | null)[] },
  maxUrlLength: number,
): { skus: string[]; hashes: string[] } {
  const skuColumn = mapping.columns.indexOf("sku");
  const skus = new Set<string>();
  const hashes = new Set<string>();
  for (const cells of table.rows) {
    const links = imageCells(cells, mapping.columns);
    let usable = false;
    for (const { raw } of links) {
      const parsed = parseImageUrl(raw, maxUrlLength);
      if (!parsed.ok) continue;
      hashes.add(parsed.sourceHash);
      usable = true;
    }
    const sku = (cells[skuColumn] ?? "").trim();
    if (usable && sku) skus.add(restoreCell(sku) ?? sku);
  }
  return { skus: [...skus], hashes: [...hashes] };
}
