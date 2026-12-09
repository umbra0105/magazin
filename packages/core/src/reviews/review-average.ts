import { REVIEW_RATING_MAX, REVIEW_RATING_MIN } from "./constants";

/**
 * Media recenziilor, ÎNTREAGĂ: zecimi de stea (45 = 4,5), rotunjită half-up la o zecimală, din suma stelelor și numărul de recenzii.
 * Singurul loc unde se calculează media (niciodată `float` stocat sau comparat). `null` fără recenzii.
 */
export function averageTenths(ratingSum: number, count: number): number | null {
  if (!Number.isSafeInteger(ratingSum) || !Number.isSafeInteger(count) || count <= 0) return null;
  // round-half-up(ratingSum × 10 / count), doar cu aritmetică întreagă
  const tenths = Math.floor((ratingSum * 20 + count) / (2 * count));
  return Math.min(REVIEW_RATING_MAX * 10, Math.max(REVIEW_RATING_MIN * 10, tenths));
}

/** Cât din steaua `star` (1–5) e plină pentru o medie dată în zecimi, în procente întregi (0, 50, 100…); fără `float`. */
export function starFillPercent(tenths: number, star: number): number {
  return Math.max(0, Math.min(100, tenths * 10 - (star - 1) * 100));
}
