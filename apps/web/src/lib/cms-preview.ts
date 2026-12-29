import { blockMediaIds, resolvePageImages, visibleBlocks, type PageEditorData } from "@ecom/core";
import { getDb } from "@ecom/db";
import type { PageView } from "./cms";
import { getStorage } from "./media";

/**
 * Ciorna salvată, gata de randat în previzualizare. FĂRĂ cache: conținutul nepublicat nu ajunge niciodată în cache-ul
 * paginilor publice (`cms.ts`).
 */
export async function draftPageView(page: PageEditorData): Promise<PageView> {
  const { slug, title, seoTitle, seoDescription, noindex } = page;
  // ca în magazin: blocurile și elementele ascunse nu apar
  const blocks = visibleBlocks(page.blocks);
  const images = await resolvePageImages(getDb(), getStorage(), blockMediaIds(blocks));
  return { slug, title, seoTitle, seoDescription, noindex, blocks, images };
}

/**
 * Numărul din ciornă al fiecărui element de listă. `visibleBlocks` păstrează aceleași obiecte, deci editorul de pe pagină
 * știe că al doilea element văzut este, de exemplu, al treilea din listă (primul fiind ascuns).
 */
export function itemIndexOf(page: PageEditorData): ReadonlyMap<unknown, number> {
  const index = new Map<unknown, number>();
  for (const block of page.blocks) {
    for (const value of Object.values(block.data as Record<string, unknown>)) {
      if (Array.isArray(value)) value.forEach((item, position) => index.set(item, position));
    }
  }
  return index;
}
