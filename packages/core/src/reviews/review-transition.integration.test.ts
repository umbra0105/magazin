import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { createCustomer, createProduct } from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { REVIEW_REJECTION_REASONS, REVIEW_STATUSES, type ReviewStatus } from "./constants";
import { ReviewError } from "./review-errors";
import { readSummary, recomputeSummary } from "./review-summary";
import { isAllowedTransition, transitionReview } from "./review-transition";

/**
 * Faza 17b, mașina de stări și sumarul, pe Postgres real. Toate tranzițiile permise și refuzate, sumarul egal cu recomputarea din
 * rânduri după FIECARE tranziție (concurența, cu tranzacții reale comise, e în `review-concurrency.integration.test.ts`). Date relative la «acum».
 */
const db = getDb();
const staff = { kind: "staff", userId: "staff_test" } as const;
const customerActor = { kind: "customer" } as const;

afterAll(async () => {
  await db.$disconnect();
});

const run = (fn: (tx: TestTx) => Promise<void>) => inRolledBackTransaction(db, fn);

async function reviewIn(tx: TestTx, status: ReviewStatus, rating = 4) {
  const customer = await createCustomer(tx);
  const product = await createProduct(tx);
  const decided = status === "pending" ? {} : { moderatedAt: new Date(), moderatedById: "staff_1" };
  const review = await tx.review.create({
    select: { id: true },
    data: {
      productId: product.id,
      customerId: customer.id,
      rating,
      body: "Recenzie de probă, suficient de lungă.",
      displayName: "Maria P.",
      status,
      ...decided,
      ...(status === "rejected" && { rejectionReason: "spam" }),
    },
  });
  // sumarul pornește corect pentru starea inițială
  await recomputeSummary(tx, product.id);
  return { id: review.id, productId: product.id, customerId: customer.id };
}

const ALLOWED: [ReviewStatus, ReviewStatus, "staff" | "customer"][] = [
  ["pending", "approved", "staff"],
  ["pending", "rejected", "staff"],
  ["approved", "rejected", "staff"],
  ["rejected", "approved", "staff"],
  ["approved", "pending", "customer"],
  ["rejected", "pending", "customer"],
];

describe("tabelul tranzițiilor", () => {
  it("exact cele șase permise; toate celelalte combinații sunt refuzate", () => {
    const allowed: string[] = [];
    for (const from of REVIEW_STATUSES) {
      for (const to of REVIEW_STATUSES) {
        for (const actor of ["staff", "customer"] as const) {
          if (isAllowedTransition(from, to, actor)) allowed.push(`${from}>${to}:${actor}`);
        }
      }
    }
    expect(allowed.sort()).toEqual(ALLOWED.map(([f, t, a]) => `${f}>${t}:${a}`).sort());
  });

  it("clientul nu poate aproba sau respinge; personalul nu poate readuce în așteptare", () => {
    expect(isAllowedTransition("pending", "approved", "customer")).toBe(false);
    expect(isAllowedTransition("pending", "rejected", "customer")).toBe(false);
    expect(isAllowedTransition("approved", "pending", "staff")).toBe(false);
  });
});

describe("transitionReview: efectul fiecărei tranziții", () => {
  it.each(ALLOWED)("%s → %s (%s): starea, decizia și sumarul", async (from, to, actorKind) => {
    await run(async (tx) => {
      const review = await reviewIn(tx, from, 4);
      const result = await transitionReview(tx, {
        reviewId: review.id,
        to,
        actor: actorKind === "staff" ? staff : customerActor,
        reason: to === "rejected" ? "off_topic" : undefined,
      });
      expect(result).toMatchObject({ from, to, productId: review.productId });
      const row = await tx.review.findUniqueOrThrow({ where: { id: review.id } });
      expect(row.status).toBe(to);
      if (to === "pending") {
        expect(row).toMatchObject({
          moderatedAt: null,
          moderatedById: null,
          rejectionReason: null,
        });
      } else {
        expect(row.moderatedAt).not.toBeNull();
        expect(row.moderatedById).toBe("staff_test");
        expect(row.rejectionReason).toBe(to === "rejected" ? "off_topic" : null);
      }
      // sumarul numără doar recenzia aprobată și e egal cu recomputarea din rânduri
      const summary = await readSummary(tx, review.productId);
      expect(summary.count).toBe(to === "approved" ? 1 : 0);
      expect(summary.ratingSum).toBe(to === "approved" ? 4 : 0);
      expect(summary).toEqual(await recomputeSummary(tx, review.productId));
    });
  });

  it.each([
    ["pending", "pending", "staff"],
    ["approved", "approved", "staff"],
    ["approved", "pending", "staff"],
    ["pending", "approved", "customer"],
    ["pending", "rejected", "customer"],
    ["rejected", "rejected", "staff"],
    ["pending", "pending", "customer"],
  ] as const)("%s → %s (%s) e refuzată și nu schimbă nimic", async (from, to, actorKind) => {
    await run(async (tx) => {
      const review = await reviewIn(tx, from, 5);
      const before = await tx.review.findUniqueOrThrow({ where: { id: review.id } });
      const summaryBefore = await readSummary(tx, review.productId);
      await expect(
        transitionReview(tx, {
          reviewId: review.id,
          to,
          actor: actorKind === "staff" ? staff : customerActor,
          reason: "spam",
        }),
      ).rejects.toMatchObject({ code: "REVIEW_INVALID_TRANSITION" });
      expect(await tx.review.findUniqueOrThrow({ where: { id: review.id } })).toEqual(before);
      expect(await readSummary(tx, review.productId)).toEqual(summaryBefore);
    });
  });

  it("respingerea cere un motiv din lista fixă; fără motiv sau cu un motiv inventat e refuzată", async () => {
    await run(async (tx) => {
      const review = await reviewIn(tx, "pending");
      for (const reason of [undefined, null, "", "prea_negativa", "1_stea", "SPAM"]) {
        await expect(
          transitionReview(tx, { reviewId: review.id, to: "rejected", actor: staff, reason }),
        ).rejects.toMatchObject({ code: "REVIEW_REASON_REQUIRED" });
      }
      expect((await tx.review.findUniqueOrThrow({ where: { id: review.id } })).status).toBe(
        "pending",
      );
      // fiecare motiv din listă e acceptat
      for (const reason of REVIEW_REJECTION_REASONS) {
        const other = await reviewIn(tx, "pending");
        await transitionReview(tx, { reviewId: other.id, to: "rejected", actor: staff, reason });
        expect(
          (await tx.review.findUniqueOrThrow({ where: { id: other.id } })).rejectionReason,
        ).toBe(reason);
      }
    });
  });

  it("revenirea respinsă → aprobată șterge motivul; aprobată → respinsă scoate recenzia din medie", async () => {
    await run(async (tx) => {
      const review = await reviewIn(tx, "rejected", 2);
      await transitionReview(tx, { reviewId: review.id, to: "approved", actor: staff });
      expect(await tx.review.findUniqueOrThrow({ where: { id: review.id } })).toMatchObject({
        status: "approved",
        rejectionReason: null,
      });
      expect(await readSummary(tx, review.productId)).toMatchObject({
        count: 1,
        averageTenths: 20,
      });
      await transitionReview(tx, {
        reviewId: review.id,
        to: "rejected",
        actor: staff,
        reason: "duplicate",
      });
      expect(await readSummary(tx, review.productId)).toMatchObject({
        count: 0,
        averageTenths: null,
      });
    });
  });

  it("recenzie inexistentă", async () => {
    await run(async (tx) => {
      await expect(
        transitionReview(tx, { reviewId: "nu-exista", to: "approved", actor: staff }),
      ).rejects.toBeInstanceOf(ReviewError);
    });
  });

  it("sumarul cu mai multe recenzii: media half-up, histograma, egal cu recomputarea", async () => {
    await run(async (tx) => {
      const product = await createProduct(tx);
      const ratings = [5, 5, 4, 4, 4, 3, 1];
      for (const rating of ratings) {
        const customer = await createCustomer(tx);
        const review = await tx.review.create({
          select: { id: true },
          data: {
            productId: product.id,
            customerId: customer.id,
            rating,
            body: "Text suficient de lung.",
            displayName: "A. B.",
          },
        });
        await transitionReview(tx, { reviewId: review.id, to: "approved", actor: staff });
      }
      const summary = await readSummary(tx, product.id);
      expect(summary).toMatchObject({ count: 7, ratingSum: 26, averageTenths: 37 }); // 3,714… → 3,7
      expect(summary.distribution).toEqual({ 1: 1, 2: 0, 3: 1, 4: 3, 5: 2 });
      expect(summary).toEqual(await recomputeSummary(tx, product.id));
    });
  });
});
