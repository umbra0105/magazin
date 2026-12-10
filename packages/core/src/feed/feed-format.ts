import { richTextToPlain } from "../catalog/rich-text/plain-text";

/**
 * Formatarea valorilor din feed-ul Google Merchant (Faza 17d). Funcții pure. Sumele sunt `int` în bani, formatate cu aritmetică
 * întreagă («199.00 RON»): niciodată `float`, nicio rotunjire (o sumă care nu e număr întreg de bani e o eroare, nu se corectează).
 */

/** Limitele Google: titlu 150 de caractere, descriere 5000. */
export const FEED_TITLE_MAX = 150;
export const FEED_DESCRIPTION_MAX = 5000;

export function feedPrice(minor: number, currency: string): string {
  if (!Number.isSafeInteger(minor) || minor < 0) {
    throw new RangeError("Suma din feed e un număr întreg, nenegativ, de bani");
  }
  const cents = minor % 100;
  // împărțire exactă: (minor - rest) e multiplu de 100
  const units = (minor - cents) / 100;
  return `${units}.${String(cents).padStart(2, "0")} ${currency}`;
}

/** Taie la `max` caractere (puncte de cod, nu unități UTF-16), fără să rupă un emoji; adaugă «…» doar dacă a tăiat. */
function cut(text: string, max: number): string {
  const chars = [...text];
  if (chars.length <= max) return text;
  return `${chars
    .slice(0, max - 1)
    .join("")
    .trimEnd()}…`;
}

const oneLine = (text: string): string => text.replace(/\s+/g, " ").trim();

/** Titlul produsului și, la variante, valorile opțiunilor (`variantLabel` gol la produsul fără variante). */
export function feedTitle(productTitle: string, variantLabel: string): string {
  const base = oneLine(productTitle);
  const label = oneLine(variantLabel);
  return cut(label === "" ? base : `${base} - ${label}`, FEED_TITLE_MAX);
}

/** Text simplu din descrierea sanitizată; dacă lipsește, titlul. */
export function feedDescription(html: string | null, fallbackTitle: string): string {
  const plain = richTextToPlain(html).replace(/\s+/g, " ").trim();
  return cut(plain === "" ? oneLine(fallbackTitle) : plain, FEED_DESCRIPTION_MAX);
}

/** GTIN-8, 12, 13 sau 14, cu cifra de control GS1 corectă. */
export function isValidGtin(value: string): boolean {
  if (!/^(?:\d{8}|\d{12,14})$/.test(value)) return false;
  const digits = [...value].map(Number);
  const check = digits.pop() as number;
  let sum = 0;
  for (let i = 0; i < digits.length; i += 1) {
    // de la dreapta spre stânga, prima cifră (cea de lângă cifra de control) are ponderea 3
    const weight = (digits.length - 1 - i) % 2 === 0 ? 3 : 1;
    sum += (digits[i] as number) * weight;
  }
  return (10 - (sum % 10)) % 10 === check;
}

const isoSeconds = (date: Date): string => `${date.toISOString().slice(0, 19)}Z`;

/** Fereastra promoției în formatul Google («start/end», ISO 8601 în UTC); fără ambele capete, nu există fereastră. */
export function salePriceWindow(start: Date | null, end: Date | null): string | null {
  return start && end ? `${isoSeconds(start)}/${isoSeconds(end)}` : null;
}
