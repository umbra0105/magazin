import type { PublicMenuItem } from "@ecom/core";
import { legalPath, type LegalKind } from "@ecom/shared/legal";

/**
 * Regulile pure ale cadrului vitrinei (header, footer): ce element e activ, dezactivat sau ascuns; lățimea containerului; legătura
 * de telefon. Linkurile din subsol vin din meniurile editabile (Faza 16a). Fără acces la date, ca să se poată testa pe valori. Încărcarea datelor: `storefront-chrome.ts`.
 */

/**
 * Elementele din header care aparțin fazelor viitoare. Cât timp faza lor nu e gata, apar doar ca structură (dezactivate), fără
 * funcționalitate fictivă; faza care le face întoarce valoarea la `true` (aici, într-un singur loc) și le activează:
 *  - `search`: căutarea cu rezultate (Faza 7);
 *  - `cart`: coșul (Faza 8);
 *  - `wishlist`: lista de favorite (după Faza 7; în spatele steagului `wishlist`).
 */
export const STOREFRONT_READINESS = { search: true, cart: true, wishlist: true } as const;

export type SlotState = "active" | "disabled" | "hidden";

export interface HeaderSlots {
  search: SlotState;
  cart: SlotState;
  wishlist: SlotState;
}

export function headerSlots(input: {
  wishlistFlag: boolean;
  readiness: { search: boolean; cart: boolean; wishlist: boolean };
}): HeaderSlots {
  const { readiness } = input;
  return {
    search: readiness.search ? "active" : "disabled",
    cart: readiness.cart ? "active" : "disabled",
    wishlist: !input.wishlistFlag ? "hidden" : readiness.wishlist ? "active" : "disabled",
  };
}

/** `tel:` doar dintr-un număr cu cel puțin 6 cifre; păstrează plusul de la început și cifrele, nimic altceva. */
export function telHref(phone: string): string | null {
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length < 6 || !/^[+\d\s().-]+$/.test(trimmed)) return null;
  return `tel:${trimmed.startsWith("+") ? "+" : ""}${digits}`;
}

const pathOf = (href: string): string => href.replace(/\/+$/, "");

const hrefsOf = (items: readonly PublicMenuItem[]): string[] =>
  items.flatMap((item) => [pathOf(item.href), ...hrefsOf(item.children)]);

/**
 * Legăturile legale din subsol (Faza 16d): cele din meniul «footer-legal», apoi paginile legale PUBLICATE pe care meniul nu
 * le leagă deja. Cu nimic publicat, meniul rămâne exact cum e.
 */
export function withLegalLinks(
  menu: readonly PublicMenuItem[],
  published: readonly { kind: LegalKind; title: string }[],
): PublicMenuItem[] {
  const linked = new Set(hrefsOf(menu));
  return [
    ...menu,
    ...published
      .filter((page) => !linked.has(legalPath(page.kind)))
      .map((page) => ({
        id: `legal-${page.kind}`,
        label: page.title,
        href: legalPath(page.kind),
        external: false,
        openInNewTab: false,
        children: [],
      })),
  ];
}

/** Adresa unei pagini legale, doar când e publicată (bannerul de cookie-uri, «Contact», «Anunță-mă»). */
export function publishedLegalHref(
  published: readonly { kind: LegalKind }[],
  kind: LegalKind,
): string | null {
  return published.some((page) => page.kind === kind) ? legalPath(kind) : null;
}
