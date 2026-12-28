import { unstable_cache } from "next/cache";
import { cache } from "react";
import {
  CATALOG_TAG,
  CMS_TAG,
  CmsPublicReader,
  STOREFRONT_CHROME_TAG,
  blockMediaIds,
  defaultHomeBlocks,
  defaultItems,
  isPageSlugShape,
  publicItems,
  resolvePageImages,
  type Block,
  type MenuKey,
  type PageImage,
  type PagePlacement,
  type PublicMenuItem,
  type PublicPage,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { getStorage } from "./media";
import { getFeatureFlags } from "./services";

/**
 * Conținutul public (Faza 16a), citit doar din varianta publicată și ținut în cache cu etichete: `cms` (publicare,
 * retragere, ștergere, meniuri) și `catalog` (imaginile regenerate, produse, categorii). O eroare de citire nu se păstrează
 * în cache (`unstable_cache` nu memorează excepții).
 */

const reader = () => new CmsPublicReader(getDb());

/** O pagină gata de randat: blocurile și imaginile lor; date simple (trec prin cache-ul de date). */
export interface PageView {
  slug: string | null;
  title: string;
  seoTitle: string | null;
  seoDescription: string | null;
  noindex: boolean;
  blocks: Block[];
  images: Record<string, PageImage>;
}

async function view(page: PublicPage | null): Promise<PageView | null> {
  if (!page) return null;
  const { slug, title, seoTitle, seoDescription, noindex, blocks } = page;
  const images = await resolvePageImages(getDb(), getStorage(), blockMediaIds(blocks));
  return { slug, title, seoTitle, seoDescription, noindex, blocks, images };
}

const CACHE = { tags: [CMS_TAG, CATALOG_TAG], revalidate: 60 };

const readPageCached = unstable_cache(
  async (slug: string) => view(await reader().getPublishedPage(slug)),
  ["cms-page"],
  CACHE,
);

const readHomeCached = unstable_cache(
  async () => view(await reader().getPublishedHome()),
  ["cms-home"],
  CACHE,
);

const readPlacementCached = unstable_cache(
  async (placement: PagePlacement) => view(await reader().getPublishedPlacement(placement)),
  ["cms-placement"],
  CACHE,
);

/**
 * Pagina publicată care îmbracă o pagină a magazinului (lucrări, contact), sau `null`. La o eroare de citire pagina
 * magazinului apare în forma ei obișnuită.
 */
export const getPlacementPage = cache(
  async (placement: PagePlacement): Promise<PageView | null> => {
    try {
      return await readPlacementCached(placement);
    } catch (error) {
      getLogger().warn({ err: error }, "nu pot citi pagina așezată, o arăt pe cea obișnuită");
      return null;
    }
  },
);

/** Pagina publicată de la «/<slug>», sau `null`. O adresă cu formă greșită nu ajunge nici în bază, nici în cache. */
export const getContentPage = cache(async (slug: string): Promise<PageView | null> =>
  isPageSlugShape(slug) ? readPageCached(slug) : null,
);

/**
 * Pagina de start: cea publicată din admin. Dacă lipsește, nu e publicată sau nu se poate citi (instalare veche, bază
 * fără seed sau fără migrare), compoziția implicită din cod arată homepage-ul de dinaintea CMS-ului.
 */
export const getHomePage = cache(async (): Promise<PageView> => {
  try {
    const published = await readHomeCached();
    if (published) return published;
  } catch (error) {
    getLogger().warn({ err: error }, "nu pot citi pagina de start, folosesc compoziția implicită");
  }
  return {
    slug: null,
    title: "",
    seoTitle: null,
    seoDescription: null,
    noindex: false,
    blocks: defaultHomeBlocks(),
    images: {},
  };
});

export type StorefrontMenus = Record<MenuKey, PublicMenuItem[]>;

export const defaultMenus = (): StorefrontMenus => ({
  "footer-info": publicItems(defaultItems("footer-info")),
  "footer-legal": publicItems(defaultItems("footer-legal")),
  "header-extra": publicItems(defaultItems("header-extra")),
  "footer-services": publicItems(defaultItems("footer-services")),
});

// flag-urile `blog` și `faq` sunt în cheie: la schimbarea lor se citesc alte intrări, deci legăturile spre ele apar și
// dispar imediat
const readMenusCached = unstable_cache(
  (blog: boolean, faq: boolean) => {
    void blog;
    void faq;
    return reader().getMenus();
  },
  ["cms-menus"],
  { tags: [CMS_TAG, CATALOG_TAG, STOREFRONT_CHROME_TAG], revalidate: 60 },
);

/** Meniurile vitrinei; dacă nu se pot citi, legăturile implicite (doar spre pagini care există). */
export async function getStorefrontMenus(): Promise<StorefrontMenus> {
  try {
    const flags = getFeatureFlags();
    return await readMenusCached(await flags.isEnabled("blog"), await flags.isEnabled("faq"));
  } catch (error) {
    getLogger().warn(
      { err: error },
      "nu pot citi meniurile vitrinei, folosesc legăturile implicite",
    );
    return defaultMenus();
  }
}
