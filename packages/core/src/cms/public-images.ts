import type { StorageDriver } from "@ecom/integrations";
import type { Db } from "../db-tx";
import { buildMediaUrls, pickBestVariantImage } from "../media/urls";

/** O imagine de bloc gata de pus în pagină: o variantă procesată (vitrina nu servește niciodată originalul). */
export interface PageImage {
  src: string;
  srcSet: string | null;
  width: number;
  height: number;
}

/**
 * Imaginile folosite de blocurile unei pagini, din biblioteca media. Un fișier fără nicio variantă procesată încă (sau care
 * nu mai e imagine) lipsește din rezultat: blocul se arată fără imagine.
 */
export async function resolvePageImages(
  db: Db,
  storage: StorageDriver,
  mediaIds: readonly string[],
): Promise<Record<string, PageImage>> {
  if (mediaIds.length === 0) return {};
  const rows = await db.media.findMany({
    where: { id: { in: [...mediaIds] }, mime: { startsWith: "image/" }, status: { not: "failed" } },
    select: {
      id: true,
      storageKey: true,
      width: true,
      height: true,
      blurhash: true,
      variants: true,
    },
  });
  const out: Record<string, PageImage> = {};
  for (const row of rows) {
    const picked = pickBestVariantImage(row, storage, "large");
    if (!picked) continue;
    out[row.id] = {
      src: picked.url,
      srcSet: buildMediaUrls(row, storage).srcset["webp"] ?? null,
      width: picked.width,
      height: picked.height,
    };
  }
  return out;
}
