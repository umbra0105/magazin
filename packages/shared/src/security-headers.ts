/**
 * Antetele de securitate (Faza 18a, C-20). Logică pură, folosită și în middleware (Edge): fără importuri de Node.
 *
 * Două variante de politică de conținut:
 *  - **strictă** (cu `nonce`): paginile dinamice; scripturile rulează doar de pe originea magazinului, cu nonce-ul cererii sau
 *    din sursele configurate. În producție nu există `unsafe-inline` și nici `unsafe-eval`;
 *  - **pentru paginile servite din cache** (fără `nonce`: acasă, produs, CMS, 404): un nonce nu poate intra într-un HTML
 *    pregătit dinainte, iar scripturile inline ale Next diferă de la o pagină la alta. Aici nu există `default-src` și nici
 *    `script-src` (scripturile nu sunt restricționate), iar restul directivelor sunt aceleași (decizia utilizatorului,
 *    2026-12-14).
 */

/** Sursele care vin din configurația instalării (doar origini `http(s)://gazdă[:port]`). */
export interface CspSources {
  img: string[];
  media: string[];
  connect: string[];
  frame: string[];
  formAction: string[];
  script: string[];
}

export const emptyCspSources = (): CspSources => ({
  img: [],
  media: [],
  connect: [],
  frame: [],
  formAction: [],
  script: [],
});

/** O origine, eventual cu subdomeniu wildcard. Orice altceva («;», spații, cuvinte CSP, scheme largi) se ignoră. */
const ORIGIN = /^https?:\/\/(\*\.)?[a-z0-9-]+(\.[a-z0-9-]+)*(:\d{1,5})?$/i;
const NONCE = /^[A-Za-z0-9+/=_-]+$/;

const origins = (values: readonly string[]): string[] => [
  ...new Set(values.filter((value) => ORIGIN.test(value))),
];

export interface ContentSecurityPolicyInput {
  sources: CspSources;
  /** Nonce-ul cererii; `null` pentru paginile servite din cache. */
  nonce: string | null;
  /** Doar `next dev`: React Refresh evaluează cod. */
  development: boolean;
}

export function buildContentSecurityPolicy({
  sources,
  nonce,
  development,
}: ContentSecurityPolicyInput): string {
  if (nonce !== null && !NONCE.test(nonce)) throw new Error("Nonce CSP invalid");
  const directives: [string, string[]][] = [];
  if (nonce !== null) {
    directives.push(["default-src", ["'self'"]]);
    const script = ["'self'", `'nonce-${nonce}'`, ...origins(sources.script)];
    // DOAR în dezvoltare: `next dev` are nevoie de `eval`. Niciodată în producție.
    if (development) script.push("'unsafe-eval'");
    directives.push(["script-src", script]);
  }
  directives.push(
    // atributele `onclick=` etc. nu rulează nicăieri, nici pe paginile fără restricție de scripturi
    ["script-src-attr", ["'none'"]],
    // stilurile inline sunt permise: React scrie atribute `style`, iar tema și previzualizările au `<style>`
    ["style-src", ["'self'", "'unsafe-inline'"]],
    ["img-src", ["'self'", "data:", "blob:", ...origins(sources.img)]],
    ["font-src", ["'self'"]],
    ["media-src", ["'self'", "blob:", ...origins(sources.media)]],
    ["connect-src", ["'self'", ...origins(sources.connect)]],
    ["frame-src", ["'self'", ...origins(sources.frame)]],
    ["worker-src", ["'self'", "blob:"]],
    ["manifest-src", ["'self'"]],
    ["object-src", ["'none'"]],
    ["base-uri", ["'self'"]],
    ["form-action", ["'self'", ...origins(sources.formAction)]],
    ["frame-ancestors", ["'self'"]],
  );
  return directives.map(([name, values]) => `${name} ${values.join(" ")}`).join("; ");
}

/** Antetele care nu depind de configurație: pe orice răspuns (`next.config.ts`). */
export const STATIC_SECURITY_HEADERS: ReadonlyArray<{ key: string; value: string }> = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const HSTS_MAX_AGE_SECONDS = 180 * 24 * 60 * 60;

/** HSTS doar în producție și doar când adresa publică e `https`; fără `includeSubDomains` și fără `preload`. */
export function hstsValue(input: { appUrl: string; isProduction: boolean }): string | null {
  if (!input.isProduction || !/^https:\/\//i.test(input.appUrl)) return null;
  return `max-age=${HSTS_MAX_AGE_SECONDS}`;
}
