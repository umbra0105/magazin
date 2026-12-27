import { loadEnv } from "@ecom/config";
import { CmsPublicReader, isReservedPageSlug } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger, legalPath } from "@ecom/shared";
import { blogSitemap } from "@/lib/blog";
import { faqInSitemap } from "@/lib/faq";
import { getPublishedLegalLinks } from "@/lib/legal-public";
import { portfolioSitemap } from "@/lib/portfolio";
import { type SitemapEntry } from "@/lib/seo-files";
import { getCatalogReader } from "@/lib/storefront-catalog";
import {
  BLOG_PATH,
  CONTACT_PATH,
  FAQ_PATH,
  PORTFOLIO_PATH,
  SHOP_PATH,
  blogCategoryHref,
  blogPostHref,
  brandHref,
  categoryHref,
  portfolioWorkHref,
  productHref,
} from "@/lib/storefront-urls";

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

/**
 * Toate adresele din harta sitului, din date reale: adresa canonică a fiecărui produs, categorie și marcă, cu `lastmod` și imaginea
 * principală; conținutul (pagini, legale publicate, FAQ, blog) doar cât e vizibil, iar funcțiile cu flag oprit (blog, FAQ,
 * lucrări) nu adaugă nimic. `lastmod` apare doar unde există o dată reală (paginile fixe nu au, nu se inventează una). Recenziile nu adaugă adrese.
 */
export async function collectSitemapEntries(): Promise<SitemapEntry[]> {
  const base = loadEnv().APP_URL.replace(/\/+$/, "");
  const [source, pages, blog, faq, legal, works] = await Promise.all([
    getCatalogReader().listSitemapSource(),
    contentPages(),
    blogSitemap(),
    faqInSitemap(),
    getPublishedLegalLinks(),
    portfolioSitemap(),
  ]);
  return [
    { loc: `${base}/` },
    { loc: `${base}${SHOP_PATH}` },
    { loc: `${base}${CONTACT_PATH}` },
    ...pages.map((p) => ({ loc: `${base}/${p.slug}`, lastmod: p.publishedAt })),
    // paginile legale: doar cele publicate (cele fără publicare sunt «noindex»)
    ...legal.map((p) => ({
      loc: `${base}${legalPath(p.kind)}`,
      lastmod: new Date(p.publishedAt),
    })),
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
    // doar cu funcția «Lucrări» pornită; doar lucrările publicate și indexabile
    ...(works
      ? [
          { loc: `${base}${PORTFOLIO_PATH}` },
          ...works.map((work) => ({
            loc: `${base}${portfolioWorkHref(work.slug)}`,
            lastmod: work.updatedAt,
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
}

export const SITEMAP_HEADERS = {
  "Content-Type": "application/xml; charset=utf-8",
  "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
} as const;
