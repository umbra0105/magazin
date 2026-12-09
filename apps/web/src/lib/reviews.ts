import { revalidateTag } from "next/cache";
import { REVIEWS_TAG, ReviewAdminService, ReviewService, reviewProductTag } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getMessages } from "@/messages";
import { getAudit } from "./admin-writes";
import { getFeatureFlags, getSettings } from "./services";

/**
 * Recenziile de produs în aplicație (Faza 17b). Serviciile stau în `packages/core/src/reviews`; aici doar legăm baza, jurnalul,
 * setările și invalidarea cache-ului vitrinei (eticheta `reviews` și cea a produsului). Funcția e flag-ul `reviews`.
 */
export const reviewsEnabled = (): Promise<boolean> => getFeatureFlags().isEnabled("reviews");

/** Invalidează ce arată recenzii: lista de pe pagina produsului și mediile din liste. */
export function invalidateReviews(productId: string): void {
  revalidateTag(REVIEWS_TAG);
  revalidateTag(reviewProductTag(productId));
}

export const getReviewAdmin = (): ReviewAdminService =>
  new ReviewAdminService({
    db: getDb(),
    audit: getAudit(),
    onPublicChange: invalidateReviews,
  });

/** Serviciul clientului; `customerId` vine DOAR din sesiune, niciodată din cerere. */
export const getReviewService = (): ReviewService =>
  new ReviewService({
    db: getDb(),
    getSettings: () => getSettings().getGroup("reviews"),
    anonymousLabel: getMessages().reviews.anonymous,
    onPublicChange: invalidateReviews,
  });
