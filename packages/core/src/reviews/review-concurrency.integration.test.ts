import { afterAll, describe, expect, it } from "vitest";
import { createDbClient } from "@ecom/db";
import {
  createCustomer,
  createProduct,
  makeReviewService,
  uid,
} from "../test-utils/review-fixtures";
import { ReviewError } from "./review-errors";
import { readSummary, recomputeSummary } from "./review-summary";
import { transitionReview } from "./review-transition";

/**
 * Faza 17b, concurența pe Postgres real: tranzacții adevărate, comise, pe un client cu pool propriu (ca în celelalte teste de
 * concurență ale depozitului; o tranzacție anulată din același fișier ar strica clientul comun). Sumarul recenziilor trebuie să
 * rămână egal cu recomputarea din rânduri, oricâte aprobări, respingeri, editări și ștergeri se întâmplă deodată. Curățenie la final.
 */
const db = createDbClient({ max: 20 });
const staff = { kind: "staff", userId: "staff_test" } as const;
const committed: { productIds: string[]; userIds: string[] } = { productIds: [], userIds: [] };

afterAll(async () => {
  // ștergerea produsului ia cu ea recenziile și sumarul (cascadă); clienții se șterg apoi
  await db.product.deleteMany({ where: { id: { in: committed.productIds } } });
  await db.user.deleteMany({ where: { id: { in: committed.userIds } } });
  await db.$disconnect();
});

async function committedProduct() {
  const product = await createProduct(db);
  committed.productIds.push(product.id);
  return product;
}
async function committedCustomer() {
  const customer = await createCustomer(db);
  committed.userIds.push(customer.id);
  return customer;
}
async function pendingReview(productId: string, rating: number) {
  const customer = await committedCustomer();
  const review = await db.review.create({
    select: { id: true },
    data: {
      productId,
      customerId: customer.id,
      rating,
      body: `Recenzie ${uid()}, suficient de lungă.`,
      displayName: "A. B.",
    },
  });
  return { id: review.id, customerId: customer.id };
}

async function expectSummaryConsistent(productId: string) {
  const stored = await readSummary(db, productId);
  const rows = await db.review.findMany({
    where: { productId, status: "approved" },
    select: { rating: true },
  });
  expect(stored.count).toBe(rows.length);
  expect(stored.ratingSum).toBe(rows.reduce((sum, row) => sum + row.rating, 0));
  expect(stored).toEqual(await recomputeSummary(db, productId));
}

describe("concurență pe Postgres real (tranzacții comise)", () => {
  it("12 aprobări simultane pe același produs: sumarul rămâne egal cu recenziile aprobate", async () => {
    const product = await committedProduct();
    const reviews = await Promise.all(
      Array.from({ length: 12 }, (_, i) => pendingReview(product.id, (i % 5) + 1)),
    );
    const results = await Promise.allSettled(
      reviews.map((review) =>
        transitionReview(db, { reviewId: review.id, to: "approved", actor: staff }),
      ),
    );
    const rejected = results
      .filter((r) => r.status === "rejected")
      .map((r) =>
        JSON.stringify({
          m: String((r as PromiseRejectedResult).reason),
          meta: ((r as PromiseRejectedResult).reason as { meta?: unknown }).meta,
          stack: String(((r as PromiseRejectedResult).reason as Error).stack).slice(0, 1500),
        }),
      );
    expect(rejected).toEqual([]);
    const summary = await readSummary(db, product.id);
    expect(summary.count).toBe(12);
    await expectSummaryConsistent(product.id);
  });

  it("aprobări, respingeri și ștergeri amestecate, simultan: sumarul rămâne egal cu rândurile", async () => {
    const product = await committedProduct();
    const reviews = await Promise.all(
      Array.from({ length: 15 }, (_, i) => pendingReview(product.id, (i % 5) + 1)),
    );
    // mai întâi aprobate toate, apoi o furtună de schimbări simultane
    await Promise.all(
      reviews.map((r) => transitionReview(db, { reviewId: r.id, to: "approved", actor: staff })),
    );
    const ops = reviews.map((review, index) => {
      if (index % 3 === 0)
        return transitionReview(db, {
          reviewId: review.id,
          to: "rejected",
          actor: staff,
          reason: "spam",
        });
      if (index % 3 === 1) {
        return makeReviewService(db).edit(review.customerId, review.id, {
          rating: 1,
          body: `Editată ${uid()}, suficient de lungă.`,
        });
      }
      return makeReviewService(db).deleteOwn(review.customerId, review.id);
    });
    await Promise.all(ops);
    await expectSummaryConsistent(product.id);
    expect((await readSummary(db, product.id)).count).toBe(0);
  });

  it("aprobarea simultană cu editarea aceleiași recenzii: nu rămâne nimic în sumar pe care rândul nu îl justifică", async () => {
    for (let round = 0; round < 8; round += 1) {
      const product = await committedProduct();
      const review = await pendingReview(product.id, 5);
      const settled = await Promise.allSettled([
        transitionReview(db, { reviewId: review.id, to: "approved", actor: staff }),
        makeReviewService(db).edit(review.customerId, review.id, {
          rating: 2,
          body: `Editată în cursă ${uid()}, suficient de lungă.`,
        }),
      ]);
      // oricare ordine e corectă; rezultatul trebuie să fie coerent, nu un sumar divergent
      for (const result of settled) {
        if (result.status === "rejected") expect(result.reason).toBeInstanceOf(ReviewError);
      }
      await expectSummaryConsistent(product.id);
    }
  });

  it("două trimiteri simultane ale aceluiași client pe același produs: exact una reușește", async () => {
    const product = await committedProduct();
    const customer = await committedCustomer();
    const service = makeReviewService(db);
    const body = {
      productId: product.id,
      rating: 5,
      body: "Text suficient de lung pentru recenzie.",
    };
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, () => service.submit(customer.id, body)),
    );
    const ok = results.filter((r) => r.status === "fulfilled");
    const failed = results.filter((r) => r.status === "rejected");
    expect(ok).toHaveLength(1);
    expect(failed).toHaveLength(5);
    for (const result of failed) {
      expect((result as PromiseRejectedResult).reason).toMatchObject({
        code: "REVIEW_ALREADY_EXISTS",
      });
    }
    expect(
      await db.review.count({ where: { productId: product.id, customerId: customer.id } }),
    ).toBe(1);
  });
});
