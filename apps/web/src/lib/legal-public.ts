import { unstable_cache } from "next/cache";
import { cache } from "react";
import { LEGAL_TAG, readPublishedLegal, readPublishedLegalVersions } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger, type LegalKind } from "@ecom/shared";

/**
 * Paginile legale în vitrină (Faza 16d): doar versiunile publicate, în cache cel mult 60 de secunde, cu eticheta `legal`
 * (invalidată la publicare). Consimțământul de la comandă NU citește de aici: serverul îl compune din bază, fără cache.
 */
export interface PublicLegalPage {
  kind: LegalKind;
  versionNumber: number;
  title: string;
  contentHtml: string;
  /** ISO: cache-ul de date nu păstrează obiecte `Date`. */
  effectiveFrom: string;
}

export interface PublicLegalLink {
  kind: LegalKind;
  title: string;
  versionNumber: number;
  publishedAt: string;
}

const CACHE = { tags: [LEGAL_TAG], revalidate: 60 };

const readPageCached = unstable_cache(
  async (kind: LegalKind): Promise<PublicLegalPage | null> => {
    const page = await readPublishedLegal(getDb(), kind);
    return page ? { ...page, effectiveFrom: page.effectiveFrom.toISOString() } : null;
  },
  ["legal-page"],
  CACHE,
);

const readListCached = unstable_cache(
  async (): Promise<PublicLegalLink[]> =>
    (await readPublishedLegalVersions(getDb())).map((row) => ({
      ...row,
      publishedAt: row.publishedAt.toISOString(),
    })),
  ["legal-list"],
  CACHE,
);

/** Versiunea publicată a unui tip, sau `null`. O eroare de citire nu se ascunde în spatele paginii provizorii. */
export const getPublishedLegalPage = cache((kind: LegalKind) => readPageCached(kind));

/** Paginile publicate, pentru subsol, bannerul de cookie-uri și sitemap. Dacă nu se pot citi, nu se leagă nimic. */
export async function getPublishedLegalLinks(): Promise<PublicLegalLink[]> {
  try {
    return await readListCached();
  } catch (error) {
    getLogger().warn({ err: error }, "nu pot citi paginile legale publicate");
    return [];
  }
}
