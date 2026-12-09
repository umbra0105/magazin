import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { buildAccountExport } from "../account/account-export";
import {
  createApprovedReview,
  createCustomer,
  createOrder,
  createProduct,
  daysAgo,
} from "../test-utils/review-fixtures";
import { inRolledBackTransaction } from "../test-utils/rollback";
import {
  buildReviewExport,
  isReviewRequestOptedOut,
  setReviewRequestOptOut,
} from "./review-privacy";

/**
 * Faza 17b, datele personale ale recenziilor pe Postgres real: exportul contului cu recenziile clientului (doar lista albă) și
 * preferința «Nu mai primi cereri de recenzie» (idempotentă). Totul în tranzacție anulată.
 */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

describe("exportul datelor cu recenzii", () => {
  it("cuprinde recenziile clientului, doar câmpurile din lista albă", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await createCustomer(tx);
      const other = await createCustomer(tx);
      const product = await createProduct(tx);
      const order = await createOrder(tx, {
        customerId: customer.id,
        email: customer.email,
        products: [{ variantId: product.variantId }],
        deliveredAt: daysAgo(3),
      });
      const mine = await createApprovedReview(tx, {
        productId: product.id,
        customerId: customer.id,
        rating: 4,
        body: "Textul meu, suficient de lung.",
      });
      await tx.review.update({
        where: { id: mine.id },
        data: {
          orderId: order.id,
          isVerified: true,
          reply: "Mulțumim!",
          repliedAt: new Date(),
          repliedById: "staff_secret_1",
        },
      });
      const otherProduct = await createProduct(tx);
      await createApprovedReview(tx, {
        productId: otherProduct.id,
        customerId: other.id,
        rating: 1,
        body: "Recenzia ALTUI client.",
      });
      const exported = await buildReviewExport(tx, customer.id);
      expect(exported?.reviews).toHaveLength(1);
      expect(exported?.reviews[0]).toMatchObject({
        product: "Pompă de probă",
        rating: 4,
        body: "Textul meu, suficient de lung.",
        displayName: "Maria P.",
        status: "approved",
        verifiedPurchase: true,
        reply: "Mulțumim!",
      });
      const json = JSON.stringify(exported);
      for (const secret of [
        customer.id,
        order.id,
        "staff_secret_1",
        other.id,
        "ALTUI client",
        customer.email,
      ]) {
        expect(json, secret).not.toContain(secret);
      }
      expect(Object.keys(exported?.reviews[0] ?? {}).sort()).toEqual(
        [
          "body",
          "createdAt",
          "displayName",
          "editedAt",
          "product",
          "rating",
          "reply",
          "rejectionReason",
          "status",
          "title",
          "verifiedPurchase",
        ].sort(),
      );
    });
  });

  it("exportul întreg al contului include secțiunea doar când există recenzii sau dezabonare", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await createCustomer(tx);
      const user = {
        id: customer.id,
        email: customer.email,
        emailVerified: true,
        anonymizedAt: null,
      };
      const before = await buildAccountExport(tx, user, new Date());
      expect(before).not.toHaveProperty("reviews");
      expect(await buildReviewExport(tx, customer.id)).toBeNull();
      const product = await createProduct(tx);
      await createApprovedReview(tx, { productId: product.id, customerId: customer.id, rating: 5 });
      const after = await buildAccountExport(tx, user, new Date());
      expect((after as { reviews?: unknown[] }).reviews).toHaveLength(1);
      expect(after).toHaveProperty("reviewRequestsOptedOut", false);
    });
  });
});

describe("«Nu mai primi cereri de recenzie»", () => {
  it("se pornește și se oprește idempotent; apare în export", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = await createCustomer(tx);
      expect(await isReviewRequestOptedOut(tx, customer.id)).toBe(false);
      await setReviewRequestOptOut(tx, customer.id, true);
      await setReviewRequestOptOut(tx, customer.id, true);
      expect(await isReviewRequestOptedOut(tx, customer.id)).toBe(true);
      expect(await tx.reviewRequestOptOut.count({ where: { customerId: customer.id } })).toBe(1);
      expect((await buildReviewExport(tx, customer.id))?.reviewRequestsOptedOut).toBe(true);
      await setReviewRequestOptOut(tx, customer.id, false);
      await setReviewRequestOptOut(tx, customer.id, false);
      expect(await isReviewRequestOptedOut(tx, customer.id)).toBe(false);
    });
  });
});
