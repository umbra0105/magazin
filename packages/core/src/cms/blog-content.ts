import type { PrismaClient } from "@ecom/db";
import { ValidationError } from "@ecom/shared";
import { sanitizeRichHtml } from "../catalog/rich-text/sanitize";
import { hasForbiddenLink, unwrapForbiddenLinks } from "./blocks/rich-links";
import { cmsValidationError } from "./errors";
import { LINK_MESSAGE } from "./links";

/**
 * Textul articolelor de blog (Faza 16c): același sanitizator ca descrierea produsului (`sanitizeRichHtml`, lista albă din
 * `rich-text/rules.ts`), imagini doar din biblioteca media (`<img data-media-id>`), iar legăturile doar «https://» sau
 * interne, ca la blocul «Text liber». UN SINGUR loc prin care textul ajunge în `blog_post.content`.
 */

export const hasForbiddenBlogLink = hasForbiddenLink;

/** Curățarea pură: `html: null` când nu rămâne nimic. `allowedMediaIds` lipsă = păstrează orice id cu formă validă. */
export function sanitizeBlogHtml(
  html: string,
  allowedMediaIds?: ReadonlySet<string>,
): { html: string | null; mediaIds: string[] } {
  const result = sanitizeRichHtml(html, allowedMediaIds ? { allowedMediaIds } : {});
  return {
    html: result.html === null ? null : unwrapForbiddenLinks(result.html) || null,
    mediaIds: result.mediaIds,
  };
}

const contentProblem = (message: string) => cmsValidationError([{ path: "content", message }]);

/**
 * La scriere: refuză o legătură nepermisă, curăță și păstrează doar imaginile care există în bibliotecă, sunt imagini și
 * n-au eșuat la procesare. `mediaIds` sunt cele rămase în text.
 */
export async function prepareBlogContent(
  db: Pick<PrismaClient, "media">,
  value: string,
): Promise<{ html: string | null; mediaIds: string[] }> {
  try {
    if (hasForbiddenLink(value)) throw contentProblem(LINK_MESSAGE);
    const first = sanitizeBlogHtml(value);
    if (first.mediaIds.length === 0) return first;
    const rows = await db.media.findMany({
      where: {
        id: { in: first.mediaIds },
        mime: { startsWith: "image/" },
        status: { not: "failed" },
      },
      select: { id: true },
    });
    return sanitizeBlogHtml(value, new Set(rows.map((row) => row.id)));
  } catch (error) {
    // limitele sanitizatorului (text prea lung) ajung la câmpul «Conținut»
    if (error instanceof ValidationError && !(error.details as { issues?: unknown })?.issues) {
      throw contentProblem(error.message);
    }
    throw error;
  }
}

/** Legăturile articolului cu biblioteca media devin exact coperta și imaginile din text (pe ele stă refuzul ștergerii). */
export async function syncBlogMedia(
  tx: Pick<PrismaClient, "blogPostMedia">,
  postId: string,
  mediaIds: readonly (string | null)[],
): Promise<void> {
  const wanted = [...new Set(mediaIds.filter((id): id is string => id !== null))];
  await tx.blogPostMedia.deleteMany({
    where: { postId, ...(wanted.length > 0 && { mediaId: { notIn: wanted } }) },
  });
  if (wanted.length > 0) {
    await tx.blogPostMedia.createMany({
      data: wanted.map((mediaId) => ({ postId, mediaId })),
      skipDuplicates: true,
    });
  }
}
