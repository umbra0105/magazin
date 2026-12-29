/**
 * Semnele invizibile ale previzualizării din editor: fiecare text își poartă cheia (un număr), ca apăsarea pe el să îl
 * găsească. Vizitatorii nu le primesc niciodată. U+2063 + 32 de biți (U+200B = 0, U+200C = 1) + U+2064.
 */
const START = "\u2063";
const END = "\u2064";
const ZERO = "\u200B";
const ONE = "\u200C";
const MARKER = new RegExp(`${START}([${ZERO}${ONE}]{32})${END}`, "g");

/** FNV-1a pe 32 de biți: aceeași cheie dă același număr pe server și în browser. */
export function textHash(key: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

export function markText(key: string, value: string): string {
  if (value === "") return value;
  const bits = textHash(key).toString(2).padStart(32, "0");
  return `${START}${bits.replaceAll("0", ZERO).replaceAll("1", ONE)}${END}${value}`;
}

export function markedHashes(text: string): number[] {
  return [...text.matchAll(MARKER)].map((match) =>
    parseInt((match[1] ?? "").replaceAll(ZERO, "0").replaceAll(ONE, "1"), 2),
  );
}

export const stripMarks = (text: string): string => text.replace(MARKER, "");
