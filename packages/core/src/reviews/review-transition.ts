import type { Prisma } from "@ecom/db";
import { inTx, type Db } from "../db-tx";
import { isRejectionReason, type ReviewRejectionReason, type ReviewStatus } from "./constants";
import { ReviewError } from "./review-errors";
import { lockSummary, recomputeSummaryInTx, type ReviewSummary } from "./review-summary";

/**
 * Mașina de stări a recenziilor. ACESTA e singurul fișier care scrie `Review.status` (testul de arhitectură
 * `review-status-writes` pică la orice altă scriere), ca la comenzi: fără `review.status = x` direct.
 *
 *   în așteptare → aprobată | respinsă                 (staff)
 *   aprobată     → respinsă (retragere)                (staff)  |  în așteptare (editare de client)
 *   respinsă     → aprobată (staff își schimbă decizia)          |  în așteptare (editare de client)
 *
 * Fiecare tranziție reface sumarul în ACEEAȘI tranzacție, sub blocarea rândului de sumar al produsului.
 */
export type TransitionActor = { kind: "staff"; userId: string } | { kind: "customer" };

const STAFF_TRANSITIONS: Record<ReviewStatus, readonly ReviewStatus[]> = {
  pending: ["approved", "rejected"],
  approved: ["rejected"],
  rejected: ["approved"],
};

const CUSTOMER_TRANSITIONS: Record<ReviewStatus, readonly ReviewStatus[]> = {
  pending: [],
  approved: ["pending"],
  rejected: ["pending"],
};

export function isAllowedTransition(
  from: ReviewStatus,
  to: ReviewStatus,
  actor: TransitionActor["kind"],
): boolean {
  const table = actor === "staff" ? STAFF_TRANSITIONS : CUSTOMER_TRANSITIONS;
  return table[from].includes(to);
}

export interface TransitionInput {
  reviewId: string;
  to: ReviewStatus;
  actor: TransitionActor;
  /** Obligatoriu (din lista fixă) la respingere; ignorat în rest. */
  reason?: ReviewRejectionReason | string | null;
  now?: Date;
}

export interface TransitionResult {
  reviewId: string;
  productId: string;
  from: ReviewStatus;
  to: ReviewStatus;
  summary: ReviewSummary;
}

/**
 * Tranziția într-o tranzacție deja deschisă. Apelantul a blocat deja sumarul (`lockSummary`); recitirea stării de aici e deci
 * stabilă față de alte schimbări ale aceluiași produs.
 */
export async function transitionReviewInTx(
  tx: Prisma.TransactionClient,
  input: TransitionInput,
): Promise<TransitionResult> {
  const review = await tx.review.findUnique({
    where: { id: input.reviewId },
    select: { id: true, productId: true, status: true },
  });
  if (!review) throw new ReviewError("REVIEW_NOT_FOUND", "Recenzia nu există.");
  const from = review.status as ReviewStatus;
  if (!isAllowedTransition(from, input.to, input.actor.kind)) {
    throw new ReviewError("REVIEW_INVALID_TRANSITION", "Tranziția nu e permisă.", {
      from,
      to: input.to,
    });
  }
  const now = input.now ?? new Date();
  if (input.to === "rejected") {
    if (!isRejectionReason(input.reason)) {
      throw new ReviewError("REVIEW_REASON_REQUIRED", "Respingerea cere un motiv din listă.");
    }
    await tx.review.update({
      where: { id: review.id },
      data: {
        status: "rejected",
        rejectionReason: input.reason,
        moderatedAt: now,
        moderatedById: staffId(input.actor),
      },
    });
  } else if (input.to === "approved") {
    await tx.review.update({
      where: { id: review.id },
      data: {
        status: "approved",
        rejectionReason: null,
        moderatedAt: now,
        moderatedById: staffId(input.actor),
      },
    });
  } else {
    await tx.review.update({
      where: { id: review.id },
      data: { status: "pending", rejectionReason: null, moderatedAt: null, moderatedById: null },
    });
  }
  const summary = await recomputeSummaryInTx(tx, review.productId);
  return { reviewId: review.id, productId: review.productId, from, to: input.to, summary };
}

function staffId(actor: TransitionActor): string {
  if (actor.kind !== "staff") {
    throw new ReviewError("REVIEW_INVALID_TRANSITION", "Doar personalul decide o recenzie.");
  }
  return actor.userId;
}

/** Tranziția de sine stătătoare: blochează sumarul produsului, apoi schimbă starea și reface sumarul. */
export async function transitionReview(db: Db, input: TransitionInput): Promise<TransitionResult> {
  const found = await db.review.findUnique({
    where: { id: input.reviewId },
    select: { productId: true },
  });
  if (!found) throw new ReviewError("REVIEW_NOT_FOUND", "Recenzia nu există.");
  return inTx(db, async (tx) => {
    await lockSummary(tx, found.productId);
    return transitionReviewInTx(tx, input);
  });
}
