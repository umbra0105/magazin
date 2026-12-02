import { BANNER_PLACEMENTS, ANNOUNCEMENT_TONES, can, type PermissionSubject } from "@ecom/core";
import { getMediaLibrary } from "./media";

/** Listele și drepturile comune formularelor de banner. */
export function bannerFormOptions(subject: PermissionSubject) {
  return {
    placements: [...BANNER_PLACEMENTS],
    tones: [...ANNOUNCEMENT_TONES],
    canWrite: can(subject, "content.write"),
    canPickMedia: can(subject, "media.read"),
  };
}

/** Miniaturile imaginilor alese; fără dreptul de bibliotecă media nu se întoarce nimic. */
export async function mediaThumbs(
  subject: PermissionSubject,
  mediaIds: readonly (string | null)[],
): Promise<Record<string, string>> {
  const ids = mediaIds.filter((id): id is string => id !== null);
  if (!can(subject, "media.read") || ids.length === 0) return {};
  const thumbs: Record<string, string> = {};
  for (const item of await getMediaLibrary().statuses(subject, ids)) {
    if (item.thumb) thumbs[item.id] = item.thumb.url;
  }
  return thumbs;
}
