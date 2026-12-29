/**
 * Textele schimbate de administrator, văzute de mesajele vitrinei în momentul în care sunt citite (mini-faza `editor-magazin`).
 *
 *  - Publicate: aceleași pentru toți vizitatorii; serverul le încarcă în layout-ul rădăcină, browserul le primește ca date.
 *  - Ciorna (doar previzualizarea din editor): pe cererea curentă, prin `resolve` (server) sau prin `browser`.
 *
 * Totul stă pe `globalThis`, ca straturile RSC, SSR și browserul să vadă aceeași stare, fiecare în procesul ei. Modulul
 * ajunge și în JavaScript-ul vitrinei: nu importă nimic de server.
 */

/** Texte înlocuite, pe cheie (`storefront.cart.title`, `reviews.countText#few`). */
export type TextValues = Readonly<Record<string, string>>;

export interface TextOverlay {
  texts: TextValues;
  /** Previzualizarea din editor: fiecare text poartă, invizibil, cheia lui, ca apăsarea pe el să îl găsească. */
  mark: boolean;
}

interface Shared {
  published: TextValues;
  browser: TextOverlay | null;
  resolve: (() => TextOverlay | null) | null;
}

const holder = globalThis as typeof globalThis & { __ecomTexts?: Shared };

const shared = (): Shared =>
  (holder.__ecomTexts ??= { published: {}, browser: null, resolve: null });

export function setPublishedTexts(texts: TextValues): void {
  shared().published = texts;
}

export function setBrowserTexts(overlay: TextOverlay | null): void {
  shared().browser = overlay;
}

/** Pe server: ciorna cererii curente (sau `null`). */
export function setRequestTexts(resolve: () => TextOverlay | null): void {
  shared().resolve = resolve;
}

export function activeOverlay(): TextOverlay {
  const state = shared();
  const current = typeof window === "undefined" ? state.resolve?.() : state.browser;
  return current ?? { texts: state.published, mark: false };
}

/* Marcajul invizibil: U+2063 + 32 de biți (U+200B = 0, U+200C = 1) + U+2064. Doar în previzualizarea din editor. */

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
  return `${value}${START}${bits.replace(/0/g, ZERO).replace(/1/g, ONE)}${END}`;
}

/** Numerele cheilor găsite într-un text desenat, în ordinea apariției. */
export function markedHashes(text: string): number[] {
  return [...text.matchAll(MARKER)].map((match) =>
    parseInt((match[1] ?? "").replaceAll(ZERO, "0").replaceAll(ONE, "1"), 2),
  );
}

export const stripMarks = (text: string): string => text.replace(MARKER, "");
