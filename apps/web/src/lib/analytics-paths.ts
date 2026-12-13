import type { CookieEntry } from "@ecom/shared";

/**
 * Părțile PURE ale măsurării (Faza 17d), folosite de componentele client: ce adrese se măsoară, ce cookie-uri Google se curăță la
 * retragerea acordului și dedublarea evenimentului `purchase`. Fără browser și fără server: se testează pe valori.
 */

/**
 * Adresele care NU se măsoară: administrarea și API-ul, contul clientului (conține identificatori de comandă), paginile cu jeton
 * în adresă (plată, ofertă, dezabonare, confirmare, resetare, descărcare) și autentificarea. Un prefix cu «-» la sfârșit acoperă
 * orice adresă care începe cu el (`/dezabonare-newsletter`, `/dezabonare-recenzii`).
 */
const UNTRACKED_PREFIXES = [
  "/admin",
  "/api",
  "/cont",
  "/comanda/plateste",
  "/comanda/plata",
  "/oferta",
  "/dezabonare-",
  "/confirmare-newsletter",
  "/newsletter-rezultat",
  "/resetare-parola",
  "/verificare-email",
  "/descarca",
  "/autentificare",
  "/inregistrare",
  "/recuperare-parola",
  "/plata-demo",
] as const;

/** Adresa curată a unei pagini măsurate (fără interogare, fără fragment), sau `null` când pagina nu se măsoară. */
export function trackedPath(pathname: string): string | null {
  const clean = (pathname.split(/[?#]/)[0] ?? "").replace(/\/+$/, "") || "/";
  for (const prefix of UNTRACKED_PREFIXES) {
    if (prefix.endsWith("-")) {
      if (clean.startsWith(prefix)) return null;
    } else if (clean === prefix || clean.startsWith(`${prefix}/`)) return null;
  }
  return clean;
}

/** Cookie-urile din registru, categoria «analytics», găsite într-un antet `Cookie`; un nume cu `*` e un prefix (`_ga_<proprietate>`). */
export function analyticsCookieNames(
  cookieHeader: string,
  registry: readonly Pick<CookieEntry, "name" | "category">[],
): string[] {
  const entries = registry.filter((entry) => entry.category === "analytics");
  const present = cookieHeader
    .split(";")
    .map((part) => part.split("=")[0]?.trim() ?? "")
    .filter((name) => name !== "");
  return present.filter((name) =>
    entries.some((entry) =>
      entry.name.endsWith("*")
        ? name.length > entry.name.length - 1 && name.startsWith(entry.name.slice(0, -1))
        : name === entry.name,
    ),
  );
}

export interface KeyValueStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const PURCHASES_KEY = "ecom:ga4:purchases";
const PURCHASES_KEPT = 50;

function sentIds(store: KeyValueStore): string[] {
  try {
    const parsed: unknown = JSON.parse(store.getItem(PURCHASES_KEY) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** Comanda a fost deja trimisă într-un depozit (sesiunea filei SAU memoria comună a browserului)? Un depozit care nu merge nu blochează. */
export function purchaseAlreadySent(
  stores: readonly KeyValueStore[],
  transactionId: string,
): boolean {
  return stores.some((store) => sentIds(store).includes(transactionId));
}

/** Marchează comanda în toate depozitele (cele care nu merg se sar); se păstrează ultimele 50. */
export function markPurchaseSent(stores: readonly KeyValueStore[], transactionId: string): void {
  for (const store of stores) {
    try {
      const next = [...sentIds(store).filter((id) => id !== transactionId), transactionId];
      store.setItem(PURCHASES_KEY, JSON.stringify(next.slice(-PURCHASES_KEPT)));
    } catch {
      // depozit blocat (mod privat, cotă plină): se încearcă pe celălalt
    }
  }
}
