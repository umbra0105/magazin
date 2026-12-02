import { loadEnv } from "@ecom/config";
import { CmsPublicReader } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { blogSitemap } from "@/lib/blog";
import { getCatalogReader } from "@/lib/storefront-catalog";
import { renderSitemap, type SitemapEntry } from "@/lib/seo-files";
import {
  BLOG_PATH,
  SHOP_PATH,
  blogCategoryHref,
  blogPostHref,
  brandHref,
  categoryHref,
  productHref,
} from "@/lib/storefront-urls";

export const dynamic = "force-dynamic";

/** Paginile de conținut publicate și indexabile; dacă nu se pot citi, harta sitului rămâne cu catalogul. */
async function contentPages() {
  try {
    return await new CmsPublicReader(getDb()).listSitemapPages();
  } catch (error) {
    getLogger().warn({ err: error }, "nu pot citi paginile de conținut pentru sitemap");
    return [];
  }
}

/** Sitemap-ul catalogului din date reale: adresa canonică a fiecărui produs, categorie și marcă, cu `lastmod` și imaginea principală. */
export async function GET(): Promise<Response> {
  const base = loadEnv().APP_URL.replace(/\/+$/, "");
  const [source, pages, blog] = await Promise.all([
    getCatalogReader().listSitemapSource(),
    contentPages(),
    blogSitemap(),
  ]);
  const entries: SitemapEntry[] = [
    { loc: `${base}/` },
    { loc: `${base}${SHOP_PATH}` },
    ...pages.map((p) => ({ loc: `${base}/${p.slug}`, lastmod: p.publishedAt })),
    // doar cu flag-ul `blog` pornit; doar articolele vizibile acum
    ...(blog
      ? [
          { loc: `${base}${BLOG_PATH}` },
          ...blog.categories.map((c) => ({ loc: `${base}${blogCategoryHref(c.slug)}` })),
          ...blog.posts.map((p) => ({
            loc: `${base}${blogPostHref(p.slug)}`,
            lastmod: p.updatedAt,
          })),
        ]
      : []),
    ...source.categories.map((c) => ({
      loc: `${base}${categoryHref(c.path)}`,
      lastmod: c.updatedAt,
    })),
    ...source.brands.map((b) => ({ loc: `${base}${brandHref(b.slug)}`, lastmod: b.updatedAt })),
    ...source.products.map((p) => ({
      loc: `${base}${productHref(p.slug)}`,
      lastmod: p.updatedAt,
      ...(p.image ? { image: { loc: p.image, title: p.title } } : {}),
    })),
  ];
  return new Response(renderSitemap(entries), {
    headers: {
      "Content-Type": "application/xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
    },
  });
}
