/**
 * Valorile fixe ale conținutului (Faza 16a). Listele au aceleași valori ca CHECK-urile din migrație (un test o verifică).
 */

export const PAGE_STATUSES = ["draft", "published"] as const;
export type PageStatus = (typeof PAGE_STATUSES)[number];

/** Cheia paginii de start: singura pagină cu cheie; adresa ei publică e «/», deci nu are slug. */
export const HOME_PAGE_KEY = "home";

/**
 * O pagină cu «loc» se afișează pe o pagină a magazinului (lista de lucrări, contactul) în loc de adresa ei. Aceleași valori
 * ca în CHECK-urile din migrație.
 */
export const PAGE_PLACEMENTS = ["works", "contact"] as const;
export type PagePlacement = (typeof PAGE_PLACEMENTS)[number];
export const PLACEMENT_PATHS: Readonly<Record<PagePlacement, string>> = {
  works: "/lucrari",
  contact: "/contact",
};
export const placementOf = (value: unknown): PagePlacement | null =>
  PAGE_PLACEMENTS.find((placement) => placement === value) ?? null;

/** `footer-services`: prima coloană a subsolului în temele de aspect. */
export const MENU_KEYS = [
  "footer-info",
  "footer-legal",
  "header-extra",
  "footer-services",
] as const;
export type MenuKey = (typeof MENU_KEYS)[number];

export const MENU_LINK_TYPES = [
  "page",
  "category",
  "collection",
  "brand",
  "product",
  "url",
  "blogPost",
  "blogCategory",
] as const;
export type MenuLinkType = (typeof MENU_LINK_TYPES)[number];

/** Adâncimea cu care se creează fiecare meniu: în 16a cele trei locuri din vitrină sunt liste simple. */
export const MENU_DEFAULT_DEPTH: Readonly<Record<MenuKey, number>> = {
  "footer-info": 1,
  "footer-legal": 1,
  "header-extra": 1,
  "footer-services": 1,
};

export const MENU_MAX_ITEMS = 30;
export const MENU_LABEL_MAX = 80;

export const PAGE_TITLE_MAX = 200;
export const PAGE_SEO_TITLE_MAX = 200;
export const PAGE_SEO_DESCRIPTION_MAX = 500;
export const PAGE_SLUG_MAX = 80;

export const BLOCK_PRESET_NAME_MAX = 80;

export const MAX_BLOCKS_PER_PAGE = 30;
/** Mărimea maximă a listei de blocuri, ca text JSON. */
export const MAX_CONTENT_CHARS = 300_000;

export const BLOG_TITLE_MAX = 200;
export const BLOG_EXCERPT_MAX = 500;
export const BLOG_AUTHOR_MAX = 120;
export const BLOG_COVER_ALT_MAX = 160;
export const BLOG_SEO_TITLE_MAX = 200;
export const BLOG_SEO_DESCRIPTION_MAX = 500;
export const BLOG_CATEGORY_NAME_MAX = 80;
export const FAQ_QUESTION_MAX = 300;
export const FAQ_CATEGORY_NAME_MAX = 80;

/** Eticheta de cache a conținutului public (pagini, pagina de start, meniuri). */
export const CMS_TAG = "cms";

/** Eticheta de cache a textelor publicate ale magazinului. */
export const STORE_TEXTS_TAG = "store-texts";
