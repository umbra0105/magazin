import { WITHDRAWAL_FORM_HEADING_RO } from "@ecom/shared/legal-texts-ro";

/**
 * Formularul de retragere în pagina de retur (Faza 16d): secțiunea care începe cu titlul «Formular de retragere» și ține
 * până la următorul titlu de același nivel, ca să poată fi desenată separat și tipărită singură. Primește HTML deja curățat
 * (bine format); un titlu aflat într-un citat sau într-o listă nu taie textul.
 */
export interface WithdrawalSplit {
  before: string;
  form: string;
  after: string;
}

const TAG = /<(\/?)([a-z][a-z0-9]*)\b[^>]*?(\/?)>/gi;
const VOID = new Set(["br", "hr", "img"]);

const words = (html: string): string =>
  html
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("ro");

/** Titlurile `h2` care nu stau în alt element: unde încep și ce scrie în ele. */
function topLevelHeadings(html: string): { start: number; text: string }[] {
  const found: { start: number; text: string }[] = [];
  let depth = 0;
  let open: { start: number; content: number } | null = null;
  for (const match of html.matchAll(TAG)) {
    const [tag, closing, rawName, selfClosing] = match;
    const name = (rawName ?? "").toLowerCase();
    if (VOID.has(name) || selfClosing) continue;
    if (!closing) {
      if (name === "h2" && depth === 0) {
        open = { start: match.index, content: match.index + tag.length };
      }
      depth += 1;
      continue;
    }
    depth -= 1;
    if (name === "h2" && depth === 0 && open) {
      found.push({ start: open.start, text: words(html.slice(open.content, match.index)) });
      open = null;
    }
  }
  return found;
}

export function splitWithdrawalForm(html: string): WithdrawalSplit | null {
  const headings = topLevelHeadings(html);
  const wanted = words(WITHDRAWAL_FORM_HEADING_RO);
  const index = headings.findIndex((heading) => heading.text === wanted);
  const heading = headings[index];
  if (!heading) return null;
  const end = headings[index + 1]?.start ?? html.length;
  return {
    before: html.slice(0, heading.start),
    form: html.slice(heading.start, end),
    after: html.slice(end),
  };
}
