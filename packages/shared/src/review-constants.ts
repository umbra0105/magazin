/**
 * Recenziile de produs (Faza 17b): constante comune. Lista motivelor de respingere e FIXĂ: o recenzie se respinge doar pentru
 * unul dintre ele, niciodată după numărul de stele. Textele în română ale motivelor stau în `apps/web/src/messages`.
 */
export const REVIEW_STATUSES = ["pending", "approved", "rejected"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const REVIEW_REJECTION_REASONS = [
  "abusive",
  "personal_data",
  "spam",
  "off_topic",
  "duplicate",
  "suspected_fake",
] as const;
export type ReviewRejectionReason = (typeof REVIEW_REJECTION_REASONS)[number];

export function isRejectionReason(value: unknown): value is ReviewRejectionReason {
  return (
    typeof value === "string" && (REVIEW_REJECTION_REASONS as readonly string[]).includes(value)
  );
}

/** Cum își alege clientul numele afișat: «Prenume și inițială» (implicit) sau «Anonim». */
export const REVIEW_DISPLAY_CHOICES = ["initial", "anonymous"] as const;
export type ReviewDisplayChoice = (typeof REVIEW_DISPLAY_CHOICES)[number];

export const REVIEW_RATING_MIN = 1;
export const REVIEW_RATING_MAX = 5;
/** Limitele fixe (cele din baza de date); cele din setări sunt mai strânse. */
export const REVIEW_TITLE_MAX = 100;
export const REVIEW_BODY_DB_MAX = 5_000;
export const REVIEW_REPLY_MAX = 1_000;
export const REVIEW_DISPLAY_NAME_MAX = 80;

export const REVIEW_SORTS = ["newest", "best", "worst"] as const;
export type ReviewSort = (typeof REVIEW_SORTS)[number];

export function parseReviewSort(value: unknown): ReviewSort {
  return typeof value === "string" && (REVIEW_SORTS as readonly string[]).includes(value)
    ? (value as ReviewSort)
    : "newest";
}

/** Eticheta cache-ului pentru tot ce ține de recenzii (liste); pagina unui produs are în plus `reviews:product:<id>`. */
export const REVIEWS_TAG = "reviews";
export const reviewProductTag = (productId: string): string => `reviews:product:${productId}`;
