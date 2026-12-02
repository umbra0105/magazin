import { createDbMediaResolver, renderRichText, sanitizeBlogHtml } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getMessages } from "@/messages";
import { getStorage } from "./media";

/** `sizes` al imaginilor din articol: coloana de text e cel mult ~48rem lată. */
const IMAGE_SIZES = "(min-width: 48rem) 48rem, 100vw";

/**
 * HTML-ul unui articol, gata de pus în pagină: RE-CURĂȚAT cu regulile blogului (nu avem încredere în ce e în bază), cu
 * imaginile rezolvate din biblioteca media. Afișarea trece prin `RichTextView`.
 */
export function renderBlogHtml(content: string | null): Promise<string> {
  const clean = content === null ? null : sanitizeBlogHtml(content).html;
  return renderRichText(clean, createDbMediaResolver(getDb(), getStorage()), {
    tableLabel: getMessages().richText.tableLabel,
    imageSizes: IMAGE_SIZES,
  });
}
