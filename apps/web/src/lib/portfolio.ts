import { unstable_cache } from "next/cache";
import { cache } from "react";
import {
  CATALOG_TAG,
  CMS_TAG,
  findPublicWorkRedirect,
  getPublicWork,
  getPublicWorkTitle,
  isValidSlug,
  listPublicWorks,
  listPublicWorkTypes,
  portfolioSitemapEntries,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { getStorage } from "./media";
import { getFeatureFlags } from "./services";

/**
 * Portofoliul în vitrină (mini-faza `lucrari`). Funcția `portfolio` se citește la fiecare cerere, în afara cache-ului;
 * datele stau în cache cel mult 60 de secunde (eticheta `cms`, invalidată la orice scriere din admin, plus `catalog`
 * pentru imagini). Cititorii întorc doar lucrări publicate.
 */
const CACHE = { tags: [CMS_TAG, CATALOG_TAG], revalidate: 60 };

export const portfolioEnabled = (): Promise<boolean> => getFeatureFlags().isEnabled("portfolio");

const listCached = unstable_cache(
  (typeSlug: string) =>
    listPublicWorks(getDb(), getStorage(), { ...(typeSlug !== "" && { typeSlug }) }),
  ["portfolio-list"],
  CACHE,
);

/** Lucrările publicate, toate sau dintr-un tip; un tip cu formă greșită nu ajunge nici în bază, nici în cache. */
export const listPortfolioWorks = async (typeSlug = "") =>
  typeSlug === "" || isValidSlug(typeSlug) ? listCached(typeSlug) : [];

export const listPortfolioTypes = unstable_cache(
  () => listPublicWorkTypes(getDb()),
  ["portfolio-types"],
  CACHE,
);

export const otherPortfolioWorks = unstable_cache(
  (excludeId: string) => listPublicWorks(getDb(), getStorage(), { excludeId, take: 3 }),
  ["portfolio-others"],
  CACHE,
);

const workCached = unstable_cache(
  (slug: string) => getPublicWork(getDb(), getStorage(), slug),
  ["portfolio-work"],
  CACHE,
);

/** Lucrarea publicată de la o adresă, sau `null`. */
export const getPortfolioWork = cache(async (slug: string) =>
  isValidSlug(slug) ? workCached(slug) : null,
);

/** Adresa nouă a unei lucrări redenumite (citită direct: se cere doar când adresa veche nu mai are pagină). */
export const portfolioRedirect = async (slug: string): Promise<string | null> =>
  isValidSlug(slug) ? findPublicWorkRedirect(getDb(), slug) : null;

/**
 * Titlul lucrării din `?lucrare=` pentru formularul de contact; `null` cu funcția oprită, la o adresă greșită sau la o
 * lucrare nepublicată.
 */
export async function portfolioContactTitle(slug: unknown): Promise<string | null> {
  if (typeof slug !== "string" || !isValidSlug(slug) || !(await portfolioEnabled())) return null;
  return getPublicWorkTitle(getDb(), slug);
}

/** Lucrările pentru harta sitului; `null` cu funcția oprită sau când nu se pot citi. */
export async function portfolioSitemap(): Promise<Awaited<
  ReturnType<typeof portfolioSitemapEntries>
> | null> {
  try {
    return (await portfolioEnabled()) ? await portfolioSitemapEntries(getDb()) : null;
  } catch (error) {
    getLogger().warn({ err: error }, "nu pot citi lucrările pentru sitemap");
    return null;
  }
}
