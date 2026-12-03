import { loadEnv } from "@ecom/config";
import { CmsPublicReader, isReservedPageSlug } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { blogSitemap } from "@/lib/blog";
import { faqInSitemap } from "@/lib/faq";
import { getCatalogReader } from "@/lib/storefront-catalog";
import { renderSitemap, type SitemapEntry } from "@/lib/seo-files";
import {
  BLOG_PATH,
  CONTACT_PATH,
  FAQ_PATH,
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
    const pages = await new CmsPublicReader(getDb()).listSitemapPages();
    // o adresă devenită rută a aplicației (de exemplu «blog») nu mai e a paginii
    return pages.filter((page) => !isReservedPageSlug(page.slug));
  } catch (error) {
    getLogger().warn({ err: error }, "nu pot citi paginile de conținut pentru sitemap");
    return [];
  }
}

/** Sitemap-ul catalogului din date reale: adresa canonică a fiecărui produs, categorie și marcă, cu `lastmod` și imaginea principală. */
export async function GET(): Promise<Response> {
  const base = loadEnv().APP_URL.replace(/\/+$/, "");
  const [source, pages, blog, faq] = await Promise.all([
    getCatalogReader().listSitemapSource(),
    contentPages(),
    blogSitemap(),
    faqInSitemap(),
  ]);
  const entries: SitemapEntry[] = [
    { loc: `${base}/` },
    { loc: `${base}${SHOP_PATH}` },
    { loc: `${base}${CONTACT_PATH}` },
    ...pages.map((p) => ({ loc: `${base}/${p.slug}`, lastmod: p.publishedAt })),
    ...(faq ? [{ loc: `${base}${FAQ_PATH}` }] : []),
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
