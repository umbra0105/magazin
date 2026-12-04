import { renderRichText, sanitizeLegalHtml } from "@ecom/core";
import { getMessages } from "@/messages";

/**
 * HTML-ul unei pagini legale, gata de pus în pagină: RE-CURĂȚAT la fiecare afișare cu aceeași funcție ca la scriere (nu
 * avem încredere în ce e în bază), fără imagini. Afișarea trece prin `RichTextView`.
 */
export function renderLegalHtml(html: string): Promise<string> {
  return renderRichText(sanitizeLegalHtml(html), async () => new Map(), {
    tableLabel: getMessages().richText.tableLabel,
    imageSizes: "100vw",
  });
}
