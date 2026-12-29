/**
 * Textele schimbate de administrator, văzute de mesajele vitrinei în momentul în care sunt citite (mini-faza `editor-magazin`).
 *
 *  - Publicate: aceleași pentru toți vizitatorii; serverul le încarcă în layout-ul rădăcină, browserul le primește ca date.
 *  - Ciorna (doar previzualizarea din editor): pe cererea curentă, prin `resolve` (server) sau prin `browser`.
 *
 * Totul stă pe `globalThis`, ca straturile RSC, SSR și browserul să vadă aceeași stare, fiecare în procesul ei. Modulul
 * ajunge și în JavaScript-ul vitrinei: nu importă nimic de server și nu conține nimic al editorului.
 */

/** Texte înlocuite, pe cheie (`storefront.cart.title`, `reviews.countText#few`). */
export type TextValues = Readonly<Record<string, string>>;

export interface TextOverlay {
  texts: TextValues;
  /** Doar în previzualizarea din editor: pune pe fiecare text, invizibil, cheia lui (vezi `marks.ts`). */
  decorate?: (key: string, value: string) => string;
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
  return current ?? { texts: state.published };
}
