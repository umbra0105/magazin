/**
 * Ce politică de conținut primește o adresă (Faza 18a). Logică pură, pentru middleware (Edge).
 *
 *  - `strict`: pagină dinamică, cu nonce;
 *  - `cached`: pagină servită din cache (acasă, produs, pagini CMS, 404): fără restricție de scripturi (decizia
 *    utilizatorului, 2026-12-14);
 *  - `none`: nu e pagină (API, fișiere, feed): își păstrează antetele proprii.
 *
 * O pagină nouă se adaugă în `STRICT_PAGE_PATTERNS`; testul `csp-routes.test.ts` citește folderul aplicației și pică dacă
 * lipsește. `/admin` e strict în întregime (are și o pagină 404 proprie, dinamică).
 */
export type CspClass = "strict" | "cached" | "none";

export const STRICT_PAGE_PATTERNS: readonly string[] = [
  "/autentificare",
  "/inregistrare",
  "/install",
  "/recuperare-parola",
  "/resetare-parola",
  "/verificare-email",
  "/checkout",
  "/mentenanta",
  "/oferta/[jeton]",
  "/anpc-sal-sol",
  "/retragere",
  "/garantie-legala",
  "/blog",
  "/blog/[slug]",
  "/blog/categorie/[slug]",
  "/lucrari",
  "/lucrari/[slug]",
  "/brand/[slug]",
  "/categorie/[...path]",
  "/cautare",
  "/colectie/[slug]",
  "/comanda/confirmare",
  "/comanda/plata/[paymentId]",
  "/comanda/plateste/[token]",
  "/comanda/urmarire",
  "/confirmare-newsletter/[token]",
  "/contact",
  "/cont",
  "/cont/adrese",
  "/cont/comenzi",
  "/cont/comenzi/[id]",
  "/cont/date-personale",
  "/cont/favorite",
  "/cont/produsele-mele",
  "/cont/produsele-mele/[token]",
  "/cont/puncte",
  "/cont/recenzii",
  "/cont/recenzii/[id]",
  "/cont/recenzii/nou",
  "/cont/retururi",
  "/cont/retururi/[id]",
  "/cont/retururi/nou",
  "/cont/vouchere",
  "/cos",
  "/dezabonare-newsletter/[token]",
  "/dezabonare-recenzii/[token]",
  "/drepturile-persoanei",
  "/intrebari-frecvente",
  "/magazin",
  "/newsletter-rezultat",
  "/plata-demo/[paymentRef]",
  "/politica-cookie-uri",
  "/politica-de-confidentialitate",
  "/politica-de-retur",
  "/termeni-si-conditii",
  // pagini de probă, doar în dezvoltare și în build-ul E2E (`*.e2e.tsx`); nu există în producție. Proba de consimțământ
  // lipsește intenționat: e statică și pune scripturi inventate, iar în producție adresa ei e un 404 (clasa «din cache»)
  "/galerie-vitrina",
  "/galerie-vitrina/cos",
  "/harness-vitrina/carduri",
  "/harness-vitrina/eroare",
  "/harness-vitrina/incarcare",
];

/** Secțiunile ale căror rute întorc date sau fișiere, nu pagini. */
const NOT_PAGE_SECTIONS = [
  "/api",
  "/media",
  "/storage",
  "/descarca",
  "/feed",
  "/sitemap",
  "/_next",
];
const NOT_PAGE_FILES = [
  "/sitemap.xml",
  "/robots.txt",
  "/llms.txt",
  "/theme.css",
  "/theme-light.css",
  "/theme-dark.css",
  "/favicon.ico",
];

const inSection = (pathname: string, base: string): boolean =>
  pathname === base || pathname.startsWith(`${base}/`);

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

function matcher(pattern: string): RegExp {
  const source = pattern
    .split("/")
    .map((segment) => {
      if (/^\[\.\.\..+\]$/.test(segment)) return ".+";
      if (/^\[.+\]$/.test(segment)) return "[^/]+";
      return escape(segment);
    })
    .join("/");
  return new RegExp(`^${source}$`);
}

const STRICT = STRICT_PAGE_PATTERNS.map(matcher);

export function cspClassOf(pathname: string): CspClass {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") || "/" : pathname;
  if (NOT_PAGE_FILES.includes(path) || NOT_PAGE_SECTIONS.some((base) => inSection(path, base))) {
    return "none";
  }
  if (inSection(path, "/admin") || STRICT.some((pattern) => pattern.test(path))) return "strict";
  return "cached";
}
