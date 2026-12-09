/**
 * Textul unei recenzii și al răspunsului magazinului: TEXT SIMPLU. Nu se interpretează niciodată ca HTML: se normalizează aici
 * (caractere de control eliminate, spații normalizate, tăiat la limită) și se randează ESCAPAT, cu rânduri noi păstrate.
 * Etichetele scrise de client rămân text vizibil (nu se «curăță»), pentru că nu ajung nicăieri ca markup.
 */

/**
 * Caracterele eliminate: de control (în afară de tab, rând nou și retur de car, tratate separat), cele invizibile de formatare
 * (lățime zero, marcaje de direcție) și separatorii de linie și de paragraf Unicode.
 */
function isStrippedCodePoint(code: number): boolean {
  if (code <= 0x08 || code === 0x0b || code === 0x0c) return true;
  if (code >= 0x0e && code <= 0x1f) return true;
  if (code >= 0x7f && code <= 0x9f) return true;
  if (code >= 0x200b && code <= 0x200f) return true;
  if (code === 0x2028 || code === 0x2029) return true;
  if (code >= 0x202a && code <= 0x202e) return true;
  return code === 0x2060 || code === 0xfeff;
}

function stripControl(text: string): string {
  let out = "";
  for (const char of text) {
    const code = char.codePointAt(0) ?? 0;
    if (!isStrippedCodePoint(code)) out += char;
  }
  return out;
}

/** Spații și tab-uri dintr-un rând, inclusiv spațiul fără rupere (U+00A0, scris prin cod ca să nu rămână un caracter invizibil). */
const INLINE_SPACES = new RegExp(`[ \t${String.fromCodePoint(0xa0)}]+`, "g");

export interface NormalizeOptions {
  /** Rândurile noi se păstrează (textul recenziei); altfel tot textul devine o singură linie (titlu, nume). */
  multiline: boolean;
  maxLength: number;
}

/** Normalizează un text liber; întoarce șirul gol dacă nu rămâne nimic. */
export function normalizeReviewText(raw: unknown, options: NormalizeOptions): string {
  if (typeof raw !== "string") return "";
  let text = stripControl(raw.normalize("NFC").replace(/\r\n?/g, "\n"));
  if (options.multiline) {
    text = text
      .split("\n")
      .map((line) => line.replace(INLINE_SPACES, " ").trim())
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  } else {
    text = text.replace(/\s+/g, " ").trim();
  }
  // tăiat pe puncte de cod, nu pe unități UTF-16 (o emoticoană nu se rupe în două)
  const chars = Array.from(text);
  return chars.length > options.maxLength
    ? chars.slice(0, options.maxLength).join("").trimEnd()
    : text;
}

/** Lungimea în caractere (puncte de cod), cea cu care se aplică limitele. */
export function reviewTextLength(text: string): number {
  return Array.from(text).length;
}

const LINK =
  /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:ro|com|net|org|eu|info|biz|shop|store|xyz|top)\b)/i;

/** Textul conține un link sau o adresă? (În admin recenzia apare marcată «conține link»; nu se respinge automat.) */
export function containsLink(text: string): boolean {
  return LINK.test(text);
}

/** «Maria Popescu» → «Maria P.»; un singur cuvânt rămâne neschimbat; fără nume utilizabil → `null` (se cade pe «Anonim»). */
export function initialDisplayName(fullName: string): string | null {
  const words = stripControl(fullName.normalize("NFC"))
    .split(/\s+/)
    .filter((word) => word !== "");
  const first = words[0];
  if (!first) return null;
  const firstName = Array.from(first).slice(0, 40).join("");
  const last = words.length > 1 ? words[words.length - 1] : undefined;
  const initial = last ? Array.from(last)[0] : undefined;
  return initial ? `${firstName} ${initial.toLocaleUpperCase("ro-RO")}.` : firstName;
}

/**
 * Același criteriu ca `containsLink`, pentru Postgres (expresie regulată ARE: `\m`…`\M` sunt marginile de cuvânt, ca `\b` în JS).
 * Filtrul «conține link» din admin îl folosește; un test de integrare verifică echivalența pe un set de exemple.
 */
export const LINK_SQL_PATTERN =
  "(https?://|www\\.|\\m[a-z0-9-]+\\.(ro|com|net|org|eu|info|biz|shop|store|xyz|top)\\M)";
