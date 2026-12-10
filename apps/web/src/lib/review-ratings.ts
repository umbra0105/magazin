import { unstable_cache } from "next/cache";
import {
  REVIEWS_TAG,
  listPublicReviews,
  readSummaries,
  reviewProductTag,
  type ReviewSort,
  type ReviewSummary,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { reviewsEnabled } from "./reviews";
import { getSettings } from "./services";
import type { ReviewLdInput } from "./structured-data";

/**
 * Cititoarele PUBLICE ale recenziilor (Faza 17b), pentru vitrină. Cu flag-ul `reviews` oprit nu citesc nimic. Doar recenziile
 * APROBATE, doar câmpurile publice; datele din cache poartă eticheta `reviews` (și, la pagina unui produs, `reviews:product:<id>`),
 * invalidate la orice aprobare, retragere, editare sau ștergere. Pe liste se acceptă o întârziere de cel mult 60 de secunde.
 */
export interface CardRating {
  /** Media în zecimi de stea (45 = 4,5). */
  tenths: number;
  count: number;
}

const CARD_IDS_MAX = 200;

const cardRows = unstable_cache(
  async (idsKey: string): Promise<[string, number | null, number][]> => {
    const summaries = await readSummaries(getDb(), idsKey === "" ? [] : idsKey.split(","));
    return [...summaries.values()].map((summary) => [
      summary.productId,
      summary.averageTenths,
      summary.count,
    ]);
  },
  ["review-card-ratings"],
  { tags: [REVIEWS_TAG], revalidate: 60 },
);

/** Evaluările cardurilor dintr-o listă, dintr-o singură interogare (fără N+1); doar produsele cu cel puțin `reviews.minCountToShow` recenzii. */
export async function readCardRatings(
  productIds: readonly string[],
): Promise<ReadonlyMap<string, CardRating>> {
  const result = new Map<string, CardRating>();
  if (productIds.length === 0 || !(await reviewsEnabled())) return result;
  const { minCountToShow } = await getSettings().getGroup("reviews");
  const ids = [...new Set(productIds)].sort().slice(0, CARD_IDS_MAX);
  for (const [productId, tenths, count] of await cardRows(ids.join(","))) {
    if (tenths !== null && count >= minCountToShow) result.set(productId, { tenths, count });
  }
  return result;
}

/** O recenzie publică, gata de trimis spre browser: fără identificatori de client sau de comandă, cu datele deja formatate. */
export interface PublicReviewView {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  displayName: string;
  isVerified: boolean;
  dateText: string;
  reply: { text: string; dateText: string } | null;
}

export interface PublicReviewsView {
  items: PublicReviewView[];
  total: number;
  page: number;
  pageCount: number;
  sort: ReviewSort;
}

export interface ProductReviewsData {
  summary: ReviewSummary;
  view: PublicReviewsView;
}

/**
 * Recenziile de pe prima pagină a listei, pentru datele structurate (Faza 17d): EXACT cele afișate acolo (aprobate, cu flag-ul
 * `reviews` pornit), cu data ISO și numele afișat; fără client, comandă sau email. Separat de `ProductReviewsData`, ca să nu ajungă
 * în componentele de browser.
 */
export interface ProductReviewsLd {
  reviews: ReviewLdInput[];
}

/** Ziua în fusul și limba magazinului. */
function dayFormatter(locale: string, timeZone: string): (iso: string) => string {
  const format = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone });
  return (iso) => format.format(new Date(iso));
}

export interface RawPage {
  items: {
    id: string;
    rating: number;
    title: string | null;
    body: string;
    displayName: string;
    isVerified: boolean;
    createdAt: string;
    reply: { text: string; at: string } | null;
  }[];
  total: number;
  page: number;
  pageCount: number;
  summary: ReviewSummary;
}

function pageReader(productId: string, sort: ReviewSort, page: number, pageSize: number) {
  // eticheta produsului se știe abia aici: funcția din cache se creează per produs (cheia o diferențiază)
  return unstable_cache(
    async (): Promise<RawPage> => {
      const data = await listPublicReviews(getDb(), productId, { sort, page, pageSize });
      return {
        items: data.items.map((item) => ({
          id: item.id,
          rating: item.rating,
          title: item.title,
          body: item.body,
          displayName: item.displayName,
          isVerified: item.isVerified,
          createdAt: item.createdAt.toISOString(),
          reply: item.reply ? { text: item.reply.text, at: item.reply.at.toISOString() } : null,
        })),
        total: data.total,
        page: data.page,
        pageCount: data.pageCount,
        summary: data.summary,
      };
    },
    ["review-product-page", productId, sort, String(page), String(pageSize)],
    { tags: [REVIEWS_TAG, reviewProductTag(productId)], revalidate: 300 },
  )();
}

/**
 * Din pagina citită în pagina trimisă browserului: se copiază DOAR câmpurile publice, explicit (niciun `customerId`, `orderId`,
 * email sau stare nu poate trece, chiar dacă ar apărea în sursă), iar datele se formatează în fusul și limba magazinului.
 */
export function toReviewsView(
  raw: RawPage,
  sort: ReviewSort,
  locale: string,
  timeZone: string,
): PublicReviewsView {
  const day = dayFormatter(locale, timeZone);
  return {
    total: raw.total,
    page: raw.page,
    pageCount: raw.pageCount,
    sort,
    items: raw.items.map((item) => ({
      id: item.id,
      rating: item.rating,
      title: item.title,
      body: item.body,
      displayName: item.displayName,
      isVerified: item.isVerified,
      dateText: day(item.createdAt),
      reply: item.reply ? { text: item.reply.text, dateText: day(item.reply.at) } : null,
    })),
  };
}

/** Din pagina citită, recenziile pentru datele structurate: aceleași ca în pagină, în aceeași ordine. */
export function toReviewsLd(raw: RawPage): ProductReviewsLd {
  return {
    reviews: raw.items.map((item) => ({
      rating: item.rating,
      title: item.title,
      body: item.body,
      displayName: item.displayName,
      publishedAt: item.createdAt,
    })),
  };
}

/** Pagina de recenzii a unui produs (sau `null` cu funcția oprită), gata pentru vitrină. */
export async function readProductReviews(
  productId: string,
  sort: ReviewSort,
  page: number,
): Promise<(ProductReviewsData & { ld: ProductReviewsLd }) | null> {
  if (!(await reviewsEnabled())) return null;
  const settings = getSettings();
  const [{ pageSize }, regional] = await Promise.all([
    settings.getGroup("reviews"),
    settings.getGroup("regional"),
  ]);
  const raw = await pageReader(productId, sort, page, pageSize);
  return {
    summary: raw.summary,
    view: toReviewsView(raw, sort, regional.locale, regional.timezone),
    ld: toReviewsLd(raw),
  };
}
