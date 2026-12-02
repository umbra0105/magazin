import { renderRichText } from "@ecom/core";
import { getMessages } from "@/messages";

/**
 * HTML-ul blocului «Text liber», gata de pus în pagină: RE-SANITIZAT la fiecare afișare (nu avem încredere în ce e în bază)
 * și fără nicio imagine (rezolvatorul nu întoarce niciuna, deci orice `<img>` dispare). Afișarea trece prin `RichTextView`.
 */
export function renderBlockHtml(html: string): Promise<string> {
  return renderRichText(html, async () => new Map(), {
    tableLabel: getMessages().richText.tableLabel,
    imageSizes: "100vw",
  });
}
