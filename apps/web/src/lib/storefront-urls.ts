import {
  DEFAULT_LISTING_SORT,
  filtersToParams,
  type ListingFilters,
  type ListingSort,
} from "@ecom/core";

/**
 * Adresele publice ale catalogului (`docs/03` §1): un singur loc, ca legăturile, canonicul, sitemap-ul și redirecționările să
 * fie mereu aceleași. Produsul are o singură adresă, `/produs/<slug>` (fără categorie în ea).
 */

export const SHOP_PATH = "/magazin";
export const SEARCH_PATH = "/cautare";

export const productHref = (slug: string): string => `/produs/${slug}`;
export const categoryHref = (path: string): string => `/categorie/${path}`;
export const brandHref = (slug: string): string => `/brand/${slug}`;
export const collectionHref = (slug: string): string => `/colectie/${slug}`;
export const CONTACT_PATH = "/contact";
/** Legătură simplă spre căutarea adresei pe hartă: nimic încărcat din afară până nu apasă vizitatorul. */
export const mapsSearchHref = (address: string): string =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
export const FAQ_PATH = "/intrebari-frecvente";
export const BLOG_PATH = "/blog";
export const blogPostHref = (slug: string): string => `${BLOG_PATH}/${slug}`;
export const PORTFOLIO_PATH = "/lucrari";
export const portfolioWorkHref = (slug: string): string => `${PORTFOLIO_PATH}/${slug}`;
/** Filtrul pe tip al listei de lucrări. */
export const portfolioTypeHref = (slug: string): string => `${PORTFOLIO_PATH}?tip=${slug}`;
/** Formularul de contact cu titlul lucrării deja în mesaj (titlul îl rezolvă serverul). */
export const portfolioContactHref = (slug: string): string => `${CONTACT_PATH}?lucrare=${slug}`;
export const blogCategoryHref = (slug: string): string => `${BLOG_PATH}/categorie/${slug}`;
/** Pagina 1 nu are parametru: o singură adresă pentru același conținut. */
export const blogPageHref = (base: string, page: number): string =>
  page > 1 ? `${base}?pagina=${page}` : base;

/**
 * Adresa unei liste cu sortare, filtre și pagină. Valorile implicite NU se scriu (sortarea implicită, pagina 1, niciun filtru):
 * adresa fără parametri e forma canonică a primei pagini, deci nu există două adrese cu același conținut. Filtrele au ordine stabilă.
 */
export function listingHref(
  base: string,
  options: {
    sort?: ListingSort;
    page?: number;
    filters?: ListingFilters;
    /** Textul căutat (pagina de căutare): primul parametru din adresă. */
    query?: string;
  } = {},
): string {
  const params = new URLSearchParams();
  if (options.query) params.set("q", options.query);
  for (const [name, value] of options.filters ? filtersToParams(options.filters) : []) {
    params.set(name, value);
  }
  if (options.sort && options.sort !== DEFAULT_LISTING_SORT) params.set("sortare", options.sort);
  if (options.page && options.page > 1) params.set("pagina", String(options.page));
  const query = params.toString();
  return query ? `${base}?${query}` : base;
}
