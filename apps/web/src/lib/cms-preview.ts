import { blockMediaIds, resolvePageImages, type PageEditorData } from "@ecom/core";
import { getDb } from "@ecom/db";
import type { PageView } from "./cms";
import { getStorage } from "./media";

/**
 * Ciorna salvată, gata de randat în previzualizare. FĂRĂ cache: conținutul nepublicat nu ajunge niciodată în cache-ul
 * paginilor publice (`cms.ts`).
 */
export async function draftPageView(page: PageEditorData): Promise<PageView> {
  const { slug, title, seoTitle, seoDescription, noindex, blocks } = page;
  const images = await resolvePageImages(getDb(), getStorage(), blockMediaIds(blocks));
  return { slug, title, seoTitle, seoDescription, noindex, blocks, images };
}
