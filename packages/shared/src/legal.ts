/**
 * Registrul paginilor legale (Faza 16d): UN SINGUR loc pentru tipuri, adresele fixe și regula «de completat». Fără
 * dependențe, ca să poată fi folosit și de componentele de browser.
 */
export const LEGAL_KINDS = ["terms", "privacy", "cookies", "returns", "gdpr", "anpc"] as const;
export type LegalKind = (typeof LEGAL_KINDS)[number];

/** Adresa publică a fiecărui tip. Fixă: nu se schimbă din admin. */
export const LEGAL_SLUGS: Readonly<Record<LegalKind, string>> = {
  terms: "termeni-si-conditii",
  privacy: "politica-de-confidentialitate",
  cookies: "politica-cookie-uri",
  returns: "politica-de-retur",
  gdpr: "drepturile-persoanei",
  anpc: "anpc-sal-sol",
};

export const legalPath = (kind: LegalKind): string => `/${LEGAL_SLUGS[kind]}`;

export function isLegalKind(value: unknown): value is LegalKind {
  return typeof value === "string" && (LEGAL_KINDS as readonly string[]).includes(value);
}

export const LEGAL_TITLE_MAX = 200;
export const LEGAL_NOTE_MAX = 500;
export const LEGAL_SUMMARY_MAX = 500;

/** Un loc pe care cineva trebuie să-l completeze. O pagină care mai are unul nu se poate publica. */
export const legalPlaceholder = (what: string): string => `[de completat: ${what}]`;

const PLACEHOLDER = /\[\s*de\s+completat\b[^\]]{0,200}\]?/giu;

/** Locurile «de completat» dintr-un text simplu (spațiile de orice fel, inclusiv cele nedespărțite, se strâng). */
export function findLegalPlaceholders(text: string): string[] {
  const plain = text.replace(/[\s\u00a0\u200b]+/gu, " ");
  return [...plain.matchAll(PLACEHOLDER)].map((match) => match[0].trim());
}

/**
 * Adresele oficiale cerute de lege pentru magazinele online: valorile implicite ale setărilor `legal.*` (editabile din
 * «Setări» → «Firmă»; golite, revin la acestea). Sursele: Ordinul ANPC 72/2010 modificat prin Ordinul 505/2026 (www.anpc.ro,
 * pe prima pagină) și Ordinul ANPC 449/2022 modificat prin Ordinul 270/2026 (pictograma SAL și platforma ei).
 */
export const ANPC_URL = "https://www.anpc.ro";
export const SAL_URL = "https://reclamatiisal.anpc.ro";

/** Pagina magazinului cu notificarea armonizată despre garanția legală (Regulamentul (UE) 2025/1960). */
export const GUARANTEE_PATH = "/garantie-legala";
/** Destinația codului QR din notificare: pagina «Your Europe» despre garanții (redirecționează în română). */
export const GUARANTEE_EU_URL = "https://europa.eu/youreurope/garanții";
