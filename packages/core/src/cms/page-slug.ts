import { PAGE_SLUG_MAX } from "./constants";
import { CmsError } from "./errors";

/**
 * Adresele paginilor de conținut («/<slug>»). UN SINGUR loc pentru formă și pentru lista adreselor rezervate.
 *
 * Rezervate sunt toate segmentele de nivel superior ale aplicației (vitrină, administrare, API, fișiere servite) și cele
 * planificate: o pagină cu o astfel de adresă n-ar fi niciodată afișată sau ar ascunde o rută. Testul de arhitectură
 * `cms-reserved-slugs` citește dosarele de rute și pică dacă o rută nouă de nivel superior lipsește de aici.
 *
 * Adresele de conținut planificate în `docs/03` §1, care nu sunt rute în cod (`despre-noi`, `livrare-si-plata`,
 * `garantii`, `gdpr`, `anpc`), rămân LIBERE: sunt pagini. Adresele paginilor legale (registrul `@ecom/shared/legal`,
 * Faza 16d) sunt rezervate; testul de arhitectură `legal-routes` le leagă de rute.
 */
export const RESERVED_PAGE_SLUGS: ReadonlySet<string> = new Set([
  // vitrina
  "brand",
  "cautare",
  "categorie",
  "colectie",
  "comanda",
  "cont",
  "cos",
  "descarca",
  "harness-vitrina",
  "magazin",
  "plata-demo",
  "pret-grup",
  "produs",
  "puncte-produs",
  // dezabonarea de la cererile de recenzie (Faza 17b)
  "dezabonare-recenzii",
  // paginile legale (Faza 16d)
  "anpc-sal-sol",
  // funcția de retragere din contract
  "retragere",
  // notificarea despre garanția legală
  "garantie-legala",
  "drepturile-persoanei",
  "politica-cookie-uri",
  "politica-de-confidentialitate",
  "politica-de-retur",
  "termeni-si-conditii",
  // finalizarea comenzii, oferta, mentenanța, autentificarea
  "checkout",
  "oferta",
  "mentenanta",
  "autentificare",
  "inregistrare",
  "install",
  "recuperare-parola",
  "resetare-parola",
  "verificare-email",
  // administrare, API, fișiere și rute tehnice (și prefixele din `next.config`)
  "admin",
  "api",
  "galerie-vitrina",
  "media",
  "storage",
  // blogul și întrebările frecvente (Faza 16c)
  "blog",
  "intrebari-frecvente",
  // portofoliul (mini-faza `lucrari`)
  "lucrari",
  // newsletter (Faza 17c): pagina de confirmare, cea de dezabonare și cea cu rezultatul
  "confirmare-newsletter",
  "dezabonare-newsletter",
  "newsletter-rezultat",
  // formularul de contact (Faza 16c)
  "contact",
  // sitemap-ul împărțit (Faza 17d): `/sitemap/<n>.xml`
  "sitemap",
  // planificate (`docs/03` §1): fluxuri, pagini de stare
  "feed",
  "404",
  "500",
  // pagina de start nu are adresă proprie
  "home",
]);

/** Minuscule fără diacritice, cifre și cratimă; 1–80 de caractere; nu începe și nu se termină cu cratimă. */
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,78}[a-z0-9])?$/;

export function isPageSlugShape(slug: string): boolean {
  return slug.length <= PAGE_SLUG_MAX && SLUG.test(slug);
}

export function isReservedPageSlug(slug: string): boolean {
  return RESERVED_PAGE_SLUGS.has(slug);
}

/** Adresa validată a unei pagini, sau o eroare cu mesaj în română. Nu transformă tăcut ce a scris administratorul. */
export function assertPageSlug(input: string): string {
  const slug = input.trim();
  if (!isPageSlugShape(slug)) {
    throw new CmsError(
      "CMS_SLUG_INVALID",
      `Adresa poate avea doar litere mici fără diacritice, cifre și cratimă, între 1 și ${PAGE_SLUG_MAX} de caractere, fără cratimă la început sau la sfârșit.`,
    );
  }
  if (isReservedPageSlug(slug)) {
    throw new CmsError(
      "CMS_SLUG_RESERVED",
      `Adresa «/${slug}» este folosită de magazin și nu poate fi dată unei pagini. Alege altă adresă.`,
    );
  }
  return slug;
}
