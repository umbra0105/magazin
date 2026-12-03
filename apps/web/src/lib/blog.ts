import { unstable_cache } from "next/cache";
import { cache } from "react";
import {
  CATALOG_TAG,
  CMS_TAG,
  blogSitemapEntries,
  getPublicBlogCategory,
  getPublicBlogPost,
  isValidSlug,
  latestPublicBlogPosts,
  listPublicBlogCategories,
  listPublicBlogPosts,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { getStorage } from "./media";
import { getFeatureFlags, getSettings } from "./services";

/**
 * Blogul în vitrină (Faza 16c). Flag-ul `blog` se citește la fiecare cerere, în afara cache-ului; datele stau în cache cel
 * mult 60 de secunde (eticheta `cms`, invalidată la orice scriere din admin și de jobul programării, plus `catalog` pentru
 * imagini). Momentul «acum» se ia la fiecare umplere a cache-ului, deci un articol programat în viitor nu intră în el.
 */
const CACHE = { tags: [CMS_TAG, CATALOG_TAG], revalidate: 60 };

export const blogEnabled = (): Promise<boolean> => getFeatureFlags().isEnabled("blog");

const listCached = unstable_cache(
  (page: number, perPage: number, categoryId: string) =>
    listPublicBlogPosts(getDb(), getStorage(), {
      at: new Date(),
      page,
      perPage,
      ...(categoryId !== "" && { categoryId }),
    }),
  ["blog-list"],
  CACHE,
);

export async function listBlogPosts(page: number, categoryId = "") {
  const { postsPerPage } = await getSettings().getGroup("blog");
  const result = await listCached(page, postsPerPage, categoryId);
  return { ...result, pageCount: Math.max(1, Math.ceil(result.total / postsPerPage)) };
}

const postCached = unstable_cache(
  (slug: string) => getPublicBlogPost(getDb(), getStorage(), slug, new Date()),
  ["blog-post"],
  CACHE,
);

/** Articolul public de la o adresă, sau `null`. O adresă cu formă greșită nu ajunge nici în bază, nici în cache. */
export const getBlogPost = cache(async (slug: string) =>
  isValidSlug(slug) ? postCached(slug) : null,
);

const categoryCached = unstable_cache(
  (slug: string) => getPublicBlogCategory(getDb(), slug),
  ["blog-category"],
  CACHE,
);

export const getBlogCategory = cache(async (slug: string) =>
  isValidSlug(slug) ? categoryCached(slug) : null,
);

export const listBlogCategories = unstable_cache(
  () => listPublicBlogCategories(getDb(), new Date()),
  ["blog-categories"],
  CACHE,
);

export const latestBlogPosts = unstable_cache(
  (count: number) => latestPublicBlogPosts(getDb(), getStorage(), count, new Date()),
  ["blog-latest"],
  CACHE,
);

/** Intrările blogului pentru harta sitului; goale cu blogul oprit sau când nu se pot citi. */
export async function blogSitemap(): Promise<Awaited<
  ReturnType<typeof blogSitemapEntries>
> | null> {
  try {
    return (await blogEnabled()) ? await blogSitemapEntries(getDb(), new Date()) : null;
  } catch (error) {
    getLogger().warn({ err: error }, "nu pot citi blogul pentru sitemap");
    return null;
  }
}

/** Data unui articol în limba și fusul magazinului. */
export async function blogDateFormatter(): Promise<(iso: string) => string> {
  const regional = await getSettings().getGroup("regional");
  const format = new Intl.DateTimeFormat(regional.locale, {
    dateStyle: "long",
    timeZone: regional.timezone,
  });
  return (iso) => format.format(new Date(iso));
}
