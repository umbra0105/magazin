import type { Prisma } from "@ecom/db";
import { inTx, type Db } from "../db-tx";
import { averageTenths } from "./review-average";
import { REVIEW_RATING_MAX, REVIEW_RATING_MIN } from "./constants";

/**
 * Sumarul recenziilor APROBATE ale unui produs: numărătoare pe stele, suma și media (întreagă). Derivat din `Review`: se ține la
 * zi în aceeași tranzacție cu fiecare schimbare (aprobare, respingere, editare, ștergere) și se poate reface oricând cu
 * `recomputeSummary`. Singurul loc care scrie `product_review_summary`.
 */
export interface ReviewSummary {
  productId: string;
  /** Câte recenzii aprobate are produsul. */
  count: number;
  ratingSum: number;
  /** Media în zecimi de stea (45 = 4,5), half-up; `null` fără recenzii. */
  averageTenths: number | null;
  /** Câte recenzii aprobate are fiecare număr de stele (1–5). */
  distribution: Record<1 | 2 | 3 | 4 | 5, number>;
}

type SummaryRow = {
  productId: string;
  approvedCount: number;
  ratingSum: number;
  count1: number;
  count2: number;
  count3: number;
  count4: number;
  count5: number;
};

export function emptySummary(productId: string): ReviewSummary {
  return summaryFromRow({
    productId,
    approvedCount: 0,
    ratingSum: 0,
    count1: 0,
    count2: 0,
    count3: 0,
    count4: 0,
    count5: 0,
  });
}

export function summaryFromRow(row: SummaryRow): ReviewSummary {
  return {
    productId: row.productId,
    count: row.approvedCount,
    ratingSum: row.ratingSum,
    averageTenths: averageTenths(row.ratingSum, row.approvedCount),
    distribution: {
      1: row.count1,
      2: row.count2,
      3: row.count3,
      4: row.count4,
      5: row.count5,
    },
  };
}

/**
 * Blochează rândul de sumar al produsului (îl creează gol dacă lipsește) până la sfârșitul tranzacției. Orice schimbare de
 * recenzie începe cu asta: două tranzacții pe același produs se execută una după alta, deci recalcularea fiecăreia vede ce a
 * comis cealaltă (READ COMMITTED) și sumarul rămâne egal cu recenziile aprobate.
 */
export async function lockSummary(tx: Prisma.TransactionClient, productId: string): Promise<void> {
  await tx.$executeRaw`
    INSERT INTO "product_review_summary" ("productId", "updatedAt")
    VALUES (${productId}, now())
    ON CONFLICT ("productId") DO NOTHING`;
  await tx.$queryRaw`
    SELECT "productId" FROM "product_review_summary" WHERE "productId" = ${productId} FOR UPDATE`;
}

/** Reface sumarul din recenziile aprobate, în tranzacția dată (rândul trebuie blocat cu `lockSummary`). */
export async function recomputeSummaryInTx(
  tx: Prisma.TransactionClient,
  productId: string,
): Promise<ReviewSummary> {
  const groups = await tx.review.groupBy({
    by: ["rating"],
    where: { productId, status: "approved" },
    _count: { _all: true },
  });
  const counts: Record<number, number> = {};
  for (const group of groups) counts[group.rating] = group._count._all;
  const count = (stars: number) => counts[stars] ?? 0;
  let approvedCount = 0;
  let ratingSum = 0;
  for (let stars = REVIEW_RATING_MIN; stars <= REVIEW_RATING_MAX; stars += 1) {
    approvedCount += count(stars);
    ratingSum += stars * count(stars);
  }
  const data = {
    approvedCount,
    ratingSum,
    count1: count(1),
    count2: count(2),
    count3: count(3),
    count4: count(4),
    count5: count(5),
  };
  const row = await tx.productReviewSummary.upsert({
    where: { productId },
    create: { productId, ...data },
    update: data,
  });
  return summaryFromRow(row);
}

/** Reface sumarul unui produs de la zero (cu blocare). Folosit de teste, de admin și la nevoie. */
export function recomputeSummary(db: Db, productId: string): Promise<ReviewSummary> {
  return inTx(db, async (tx) => {
    await lockSummary(tx, productId);
    return recomputeSummaryInTx(tx, productId);
  });
}

/** Sumarul curent (gol dacă produsul nu are recenzii aprobate). */
export async function readSummary(db: Db, productId: string): Promise<ReviewSummary> {
  const row = await db.productReviewSummary.findUnique({ where: { productId } });
  return row ? summaryFromRow(row) : emptySummary(productId);
}

/** Sumarele mai multor produse dintr-o singură interogare (liste, carduri): produsele fără rând lipsesc din hartă. */
export async function readSummaries(
  db: Db,
  productIds: readonly string[],
): Promise<Map<string, ReviewSummary>> {
  const map = new Map<string, ReviewSummary>();
  if (productIds.length === 0) return map;
  const rows = await db.productReviewSummary.findMany({
    where: { productId: { in: [...productIds] } },
  });
  for (const row of rows) map.set(row.productId, summaryFromRow(row));
  return map;
}
