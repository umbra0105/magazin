import { blockMediaIds, can, type Block, type PermissionSubject } from "@ecom/core";
import { getMediaLibrary } from "./media";

/** Miniaturile imaginilor din blocuri, pentru admin. Fără dreptul de bibliotecă media nu se întoarce nimic. */
export async function blockThumbs(
  subject: PermissionSubject,
  blocks: readonly Block[],
): Promise<Record<string, string>> {
  const thumbs: Record<string, string> = {};
  const mediaIds = blockMediaIds(blocks);
  if (!can(subject, "media.read") || mediaIds.length === 0) return thumbs;
  for (let from = 0; from < mediaIds.length; from += 60) {
    for (const item of await getMediaLibrary().statuses(subject, mediaIds.slice(from, from + 60))) {
      if (item.thumb) thumbs[item.id] = item.thumb.url;
    }
  }
  return thumbs;
}
