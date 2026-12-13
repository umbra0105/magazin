import { COOKIE_REGISTRY } from "@ecom/shared/cookies";
import {
  GA4_PIECE_UNIT,
  ga4Event,
  ga4LineItem,
  type Ga4Event,
  type Ga4Item,
} from "@ecom/shared/ga4";
import { isConsentGiven, parseConsent, readConsentCookie } from "./consent";
import {
  analyticsCookieNames,
  markPurchaseSent,
  purchaseAlreadySent,
  trackedPath,
} from "./analytics-paths";

/**
 * Stratul subțire care trimite evenimentele GA4 din browser (Faza 17d). Nu are logică de business: primește evenimente deja
 * pregătite pe server și le pune în `dataLayer`, DOAR dacă (1) vizitatorul a dat acordul pentru «analitice» (citit din cookie la
 * fiecare trimitere, deci un acord retras oprește imediat orice trimitere) și (2) pagina e una măsurată (nu administrarea, nu
 * paginile cu jeton în adresă). Scriptul Google îl pune în pagină doar poarta consimțământului (`ConsentGate`); fără el,
 * `dataLayer` e doar o listă în memorie. Niciun identificator de persoană, nicio adresă cu interogare.
 */

/** Evenimentul anunțat de `ConsentGate` când alegerea se schimbă (același text ca acolo). */
export const CONSENT_CHANGED_EVENT = "ecom:consent-changed";

type DataLayerWindow = Window & { dataLayer?: unknown[] };

/** Un produs vizibil public, cu prețul public (din paginile de produs și de listă), pentru evenimentele din coș. */
export interface PublicItem {
  sku: string;
  brand: string | null;
  category: string | null;
  /** Prețul public pe bucată, în bani; `null` când produsul nu se vinde pe bucăți întregi (prețul nu se deduce în browser). */
  pieceUnitPriceMinor: number | null;
}

const publicItems = new Map<string, PublicItem>();

export function registerPublicItems(items: readonly PublicItem[]): void {
  for (const item of items) publicItems.set(item.sku, item);
}

export function publicItemOf(sku: string): PublicItem | null {
  return publicItems.get(sku) ?? null;
}

export function analyticsConsentGiven(): boolean {
  return isConsentGiven(parseConsent(readConsentCookie(document.cookie)), "analytics");
}

const gtag: (...command: unknown[]) => void = function () {
  const target = window as DataLayerWindow;
  target.dataLayer ??= [];
  // Google citește obiectul `arguments`, nu un șir de valori
  // eslint-disable-next-line prefer-rest-params
  target.dataLayer.push(arguments);
};

/** Adresa măsurată a paginii curente: fără interogare și fără fragment; `null` când pagina nu se măsoară. */
function measuredLocation(): { location: string; path: string } | null {
  const path = trackedPath(window.location.pathname);
  return path === null ? null : { location: `${window.location.origin}${path}`, path };
}

/** Trimite un eveniment GA4. `false` = nu s-a trimis (fără acord, pagină nemăsurată sau în afara browserului). */
export function sendEvent(event: Ga4Event): boolean {
  if (typeof window === "undefined" || !analyticsConsentGiven()) return false;
  const page = measuredLocation();
  if (page === null) return false;
  gtag("event", event.name, {
    ...event.params,
    page_location: page.location,
    page_path: page.path,
  });
  return true;
}

/** `page_view` pentru pagina curentă (configurarea GA are `send_page_view:false`, deci paginile se trimit doar de aici). */
export function sendPageView(): boolean {
  if (typeof window === "undefined" || !analyticsConsentGiven()) return false;
  const page = measuredLocation();
  if (page === null) return false;
  gtag("event", "page_view", {
    page_location: page.location,
    page_path: page.path,
    page_title: document.title,
  });
  return true;
}

/**
 * `purchase` o singură dată pe comandă: dacă numărul comenzii e deja marcat (în sesiunea filei SAU în memoria comună a
 * browserului), nu se trimite; marcarea se face DOAR după o trimitere reușită (fără acord, comanda rămâne netrimisă).
 */
export function sendPurchaseOnce(event: Ga4Event): boolean {
  const id = event.params["transaction_id"];
  if (typeof id !== "string" || id === "") return false;
  const stores = [window.sessionStorage, window.localStorage];
  if (purchaseAlreadySent(stores, id)) return false;
  if (!sendEvent(event)) return false;
  markPurchaseSent(stores, id);
  return true;
}

/** Domeniile pe care Google poate fi pus cookie-ul: gazda, apoi fiecare domeniu părinte (fără ultima etichetă). */
function cookieDomains(hostname: string): string[] {
  const parts = hostname.split(".");
  const domains = [""];
  for (let i = 0; i < parts.length - 1; i += 1) domains.push(parts.slice(i).join("."));
  return domains;
}

/** Șterge cookie-urile Google Analytics din browser (cele din registru, categoria «analytics»); se apelează fără acord. */
export function clearAnalyticsCookies(): void {
  for (const name of analyticsCookieNames(document.cookie, COOKIE_REGISTRY)) {
    for (const domain of cookieDomains(window.location.hostname)) {
      document.cookie = `${name}=; Max-Age=0; Path=/${domain === "" ? "" : `; Domain=${domain}`}`;
    }
  }
}

export interface CartLineSnapshot {
  variantId: string;
  sku: string;
  title: string;
  variantLabel: string | null;
  quantityTicks: string;
}

export interface CartChange {
  line: CartLineSnapshot;
  /** Cantitatea adăugată sau scoasă, în zecimi de miime, ca șir (pozitivă). */
  deltaTicks: string;
}

/** Ce s-a adăugat și ce s-a scos între două stări ale coșului (comparate pe variantă, cu cantități exacte). */
export function cartChanges(
  previous: readonly CartLineSnapshot[],
  next: readonly CartLineSnapshot[],
): { added: CartChange[]; removed: CartChange[] } {
  const before = new Map(previous.map((line) => [line.variantId, line]));
  const after = new Map(next.map((line) => [line.variantId, line]));
  const added: CartChange[] = [];
  const removed: CartChange[] = [];
  for (const [id, line] of after) {
    const was = BigInt(before.get(id)?.quantityTicks ?? "0");
    const now = BigInt(line.quantityTicks);
    if (now > was) added.push({ line, deltaTicks: (now - was).toString() });
  }
  for (const [id, line] of before) {
    const was = BigInt(line.quantityTicks);
    const now = BigInt(after.get(id)?.quantityTicks ?? "0");
    if (now < was) removed.push({ line, deltaTicks: (was - now).toString() });
  }
  return { added, removed };
}

/**
 * Articolul GA4 al unei modificări de coș. Prețul vine DOAR din prețul public cunoscut al produsului (din pagina lui), niciodată
 * din coș (care poate avea preț de grup) și niciodată calculat în browser; un produs necunoscut sau vândut pe unități de măsură
 * iese fără preț.
 */
export function cartChangeItem(change: CartChange): Ga4Item {
  const known = publicItemOf(change.line.sku);
  return ga4LineItem({
    sku: change.line.sku,
    title: change.line.title,
    variantLabel: change.line.variantLabel,
    brand: known?.brand ?? null,
    category: known?.category ?? null,
    basis: "unit",
    // fără prețul public al unei bucăți întregi, articolul se trimite ca o singură linie fără preț
    unitSymbol: known?.pieceUnitPriceMinor == null ? "" : GA4_PIECE_UNIT,
    unitDecimals: 0,
    quantityTicks: change.deltaTicks,
    unitPriceMinor: known?.pieceUnitPriceMinor ?? null,
    lineTotalMinor: null,
  });
}

export function cartEvent(
  name: "add_to_cart" | "remove_from_cart",
  currency: string,
  changes: readonly CartChange[],
): Ga4Event {
  return ga4Event(name, { currency, items: changes.map(cartChangeItem) });
}
