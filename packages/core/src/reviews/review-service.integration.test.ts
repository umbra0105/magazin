import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import {
  createApprovedReview,
  createCustomer,
  createOrder,
  createProduct,
  daysAgo,
  makeReviewService,
  type OrderShape,
  uid,
} from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { ReviewError } from "./review-errors";
import { ReviewValidationError } from "./review-service";
import { listPublicReviews } from "./review-public";
import { readSummary, recomputeSummary } from "./review-summary";

/**
 * Faza 17b, serviciile recenziilor pe Postgres real: cine poate scrie, insigna «Achiziție verificată» (calculată doar pe server),
 * editarea, ștergerea, IDOR și citirea publică. Fără date de seed; totul în tranzacții anulate, cu date relative la «acum».
 */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const run = (fn: (tx: TestTx) => Promise<void>) => inRolledBackTransaction(db, fn);
const BODY = "Pompa merge foarte bine și e liniștită.";
const input = (productId: string, over: Record<string, unknown> = {}) => ({
  productId,
  rating: 5,
  body: BODY,
  ...over,
});

const rejectsWith = async (promise: Promise<unknown>, code: string) => {
  const error = await promise.then(
    () => null,
    (e: unknown) => e,
  );
  expect(error, `era așteptat ${code}`).toBeInstanceOf(ReviewError);
  expect((error as ReviewError).code).toBe(code);
};

/** Un client cu un produs cumpărat într-o comandă livrată (cu `over` o schimbă: livrare absentă, anulare etc.). */
async function buyer(tx: TestTx, over: Partial<OrderShape> & { digital?: boolean } = {}) {
  const { digital, ...shape } = over;
  const customer = await createCustomer(tx);
  const product = await createProduct(tx);
  const order = await createOrder(tx, {
    customerId: customer.id,
    email: customer.email,
    products: [{ variantId: product.variantId, digital: digital ?? false }],
    deliveredAt: daysAgo(3),
    ...shape,
  });
  return { customer, product, order };
}

describe("insigna «Achiziție verificată» (doar pe server)", () => {
  it("comandă livrată: recenzia e verificată și legată de comandă", async () => {
    await run(async (tx) => {
      const { customer, product, order } = await buyer(tx);
      const service = makeReviewService(tx);
      const { id, isVerified } = await service.submit(customer.id, input(product.id));
      expect(isVerified).toBe(true);
      const row = await tx.review.findUniqueOrThrow({ where: { id } });
      expect(row.isVerified).toBe(true);
      expect(row.orderId).toBe(order.id);
      expect(row.status).toBe("pending");
    });
  });

  it("fără nicio comandă: se poate scrie, dar fără insignă", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const { id, isVerified } = await makeReviewService(tx).submit(customer.id, input(product.id));
      expect(isVerified).toBe(false);
      expect((await tx.review.findUniqueOrThrow({ where: { id } })).orderId).toBeNull();
    });
  });

  it.each([
    ["comandă nelivrată", { deliveredAt: undefined, fulfillmentStatus: "unfulfilled" }],
    ["comandă anulată", { status: "cancelled", fulfillmentStatus: "cancelled" }],
    ["comandă returnată integral", { status: "returned", fulfillmentStatus: "returned" }],
  ])("%s: fără insignă", async (_name, shape) => {
    await run(async (tx) => {
      const { customer, product } = await buyer(tx, shape);
      const { isVerified } = await makeReviewService(tx).submit(customer.id, input(product.id));
      expect(isVerified).toBe(false);
    });
  });

  it("comanda altui client nu dă insigna", async () => {
    await run(async (tx) => {
      const { product } = await buyer(tx);
      const other = await createCustomer(tx);
      const { isVerified } = await makeReviewService(tx).submit(other.id, input(product.id));
      expect(isVerified).toBe(false);
    });
  });

  it("alt produs din aceeași comandă nu dă insigna pentru produsul necumpărat", async () => {
    await run(async (tx) => {
      const { customer } = await buyer(tx);
      const unrelated = await createProduct(tx);
      const { isVerified } = await makeReviewService(tx).submit(customer.id, input(unrelated.id));
      expect(isVerified).toBe(false);
    });
  });

  it("produs digital: insigna cere un drept de acces nerevocat", async () => {
    await run(async (tx) => {
      const { customer, product, order } = await buyer(tx, {
        digital: true,
        deliveredAt: undefined,
      });
      const line = await tx.orderLine.findFirstOrThrow({ where: { orderId: order.id } });
      const service = makeReviewService(tx);
      // fără drept de acces: fără insignă (comanda nu are nici livrare)
      const entitlement = await tx.digitalEntitlement.create({
        data: {
          orderId: order.id,
          orderLineId: line.id,
          customerId: customer.id,
          productId: product.id,
          accessToken: `tok_${uid()}${uid()}${uid()}`,
          grantReason: "payment",
          revokedAt: new Date(),
          revokedReason: "rambursat",
        },
      });
      const revoked = await service.submit(customer.id, input(product.id));
      expect(revoked.isVerified).toBe(false);
      await tx.review.delete({ where: { id: revoked.id } });
      await tx.digitalEntitlement.update({
        where: { id: entitlement.id },
        data: { revokedAt: null, revokedReason: null },
      });
      const granted = await service.submit(customer.id, input(product.id));
      expect(granted.isVerified).toBe(true);
    });
  });

  it("mai multe variante și mai multe comenzi: se alege comanda cea mai recentă care o justifică", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const second = await tx.productVariant.create({
        data: { productId: product.id, sku: `SKU-${uid()}`, price: 12_000 },
      });
      const older = await createOrder(tx, {
        customerId: customer.id,
        email: customer.email,
        products: [{ variantId: product.variantId }],
        deliveredAt: daysAgo(30),
        placedAt: daysAgo(33),
      });
      const newer = await createOrder(tx, {
        customerId: customer.id,
        email: customer.email,
        products: [{ variantId: second.id }],
        deliveredAt: daysAgo(4),
        placedAt: daysAgo(6),
      });
      await createOrder(tx, {
        customerId: customer.id,
        email: customer.email,
        products: [{ variantId: product.variantId }],
        status: "cancelled",
        fulfillmentStatus: "cancelled",
        placedAt: daysAgo(1),
      });
      const { id } = await makeReviewService(tx).submit(customer.id, input(product.id));
      const row = await tx.review.findUniqueOrThrow({ where: { id } });
      expect(row.isVerified).toBe(true);
      expect(row.orderId).toBe(newer.id);
      expect(row.orderId).not.toBe(older.id);
    });
  });

  it("clientul nu poate trimite insigna, comanda, starea sau răspunsul: câmpurile sunt ignorate", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const other = await buyer(tx);
      const { id } = await makeReviewService(tx).submit(customer.id, {
        ...input(product.id),
        isVerified: true,
        orderId: other.order.id,
        status: "approved",
        reply: "Mulțumim!",
        moderatedAt: new Date(),
        customerId: other.customer.id,
        rejectionReason: "spam",
      });
      const row = await tx.review.findUniqueOrThrow({ where: { id } });
      expect(row).toMatchObject({
        isVerified: false,
        orderId: null,
        status: "pending",
        reply: null,
        moderatedAt: null,
        customerId: customer.id,
        rejectionReason: null,
      });
    });
  });
});

describe("cine poate scrie și ce se salvează", () => {
  it("email neverificat sau cont anonimizat: refuzat", async () => {
    await run(async (tx) => {
      const product = await createProduct(tx);
      const unverified = await createCustomer(tx, { emailVerified: false });
      const service = makeReviewService(tx);
      await rejectsWith(service.submit(unverified.id, input(product.id)), "REVIEW_NOT_ELIGIBLE");
      const anonymized = await createCustomer(tx);
      await tx.user.update({ where: { id: anonymized.id }, data: { anonymizedAt: new Date() } });
      await rejectsWith(service.submit(anonymized.id, input(product.id)), "REVIEW_NOT_ELIGIBLE");
      await rejectsWith(service.submit("nu-exista", input(product.id)), "REVIEW_NOT_ELIGIBLE");
    });
  });

  it("produs inexistent, ciornă sau arhivat: refuzat", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const service = makeReviewService(tx);
      await rejectsWith(
        service.submit(customer.id, input("nu-exista")),
        "REVIEW_PRODUCT_NOT_FOUND",
      );
      const draft = await createProduct(tx, { status: "draft" });
      await rejectsWith(service.submit(customer.id, input(draft.id)), "REVIEW_PRODUCT_NOT_FOUND");
      const archived = await createProduct(tx, { status: "archived" });
      await rejectsWith(
        service.submit(customer.id, input(archived.id)),
        "REVIEW_PRODUCT_NOT_FOUND",
      );
    });
  });

  it("a doua recenzie pe același produs: refuzată; pe alt produs: acceptată", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const first = await createProduct(tx);
      const second = await createProduct(tx);
      const service = makeReviewService(tx);
      await service.submit(customer.id, input(first.id));
      await rejectsWith(service.submit(customer.id, input(first.id)), "REVIEW_ALREADY_EXISTS");
      await service.submit(customer.id, input(second.id));
    });
  });

  it.each([
    ["stele 0", { rating: 0 }, "rating"],
    ["stele 6", { rating: 6 }, "rating"],
    ["stele fracționare", { rating: 4.5 }, "rating"],
    ["stele ca text", { rating: "5" }, "rating"],
    ["text prea scurt", { body: "scurt" }, "body"],
    ["text doar din spații", { body: "          " }, "body"],
    ["text prea lung", { body: "a".repeat(2_001) }, "body"],
    ["titlu prea lung", { title: "t".repeat(101) }, "title"],
  ])("%s: eroare de validare pe câmpul %s", async (_name, over, field) => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const error = await makeReviewService(tx)
        .submit(customer.id, input(product.id, over))
        .then(
          () => null,
          (e: unknown) => e,
        );
      expect(error).toBeInstanceOf(ReviewValidationError);
      expect(Object.keys((error as ReviewValidationError).fields)).toContain(field);
      expect(await tx.review.count({ where: { customerId: customer.id } })).toBe(0);
    });
  });

  it("dimensiunile textului vin din setări", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const service = makeReviewService(tx, { settings: { bodyMinLength: 30, bodyMaxLength: 60 } });
      await expect(
        service.submit(customer.id, input(product.id, { body: "x".repeat(29) })),
      ).rejects.toBeInstanceOf(ReviewValidationError);
      await expect(
        service.submit(customer.id, input(product.id, { body: "x".repeat(61) })),
      ).rejects.toBeInstanceOf(ReviewValidationError);
      await service.submit(customer.id, input(product.id, { body: "x".repeat(45) }));
    });
  });

  it("textul se normalizează și nu se interpretează ca HTML", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const sentinel = `<script>alert(1)</script> <img src=x onerror=alert(2)> javascript:alert(3)`;
      const { id } = await makeReviewService(tx).submit(customer.id, {
        productId: product.id,
        rating: 3,
        title: `  Titlu   cu\nrânduri  `,
        body: `${sentinel}\r\n\r\n\r\n\r\nSfârșit${String.fromCodePoint(0)}`,
      });
      const row = await tx.review.findUniqueOrThrow({ where: { id } });
      expect(row.title).toBe("Titlu cu rânduri");
      expect(row.body).toBe(`${sentinel}\n\nSfârșit`);
    });
  });

  it("numele afișat: «Prenume și inițială» (implicit), «Anonim», sau implicitul din setări", async () => {
    await run(async (tx) => {
      const service = makeReviewService(tx);
      const names: [Record<string, unknown>, string][] = [
        [{}, "Maria P."],
        [{ displayChoice: "initial" }, "Maria P."],
        [{ displayChoice: "anonymous" }, "Anonim"],
      ];
      for (const [over, expected] of names) {
        const customer = await createCustomer(tx, { name: "Maria Popescu-Vasilescu" });
        const product = await createProduct(tx);
        const { id } = await service.submit(customer.id, input(product.id, over));
        const row = await tx.review.findUniqueOrThrow({ where: { id } });
        expect(row.displayName).toBe(expected);
        // numele întreg și emailul nu ajung în instantaneu
        expect(row.displayName).not.toContain("Vasilescu");
        expect(row.displayName).not.toContain("@");
      }
      const anonymousByDefault = makeReviewService(tx, {
        settings: { defaultDisplayName: "anonymous" },
      });
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const { id } = await anonymousByDefault.submit(customer.id, input(product.id));
      expect((await tx.review.findUniqueOrThrow({ where: { id } })).displayName).toBe("Anonim");
    });
  });

  it("alegerea unui câmp de afișare nevalid e refuzată, nu ignorată", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      await expect(
        makeReviewService(tx).submit(
          customer.id,
          input(product.id, { displayChoice: "nume-intreg" }),
        ),
      ).rejects.toBeInstanceOf(ReviewValidationError);
    });
  });

  it("limita pe client pe zi (din setări) numără și editările; ceasul e injectat", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const [a, b, c] = [await createProduct(tx), await createProduct(tx), await createProduct(tx)];
      let clock = new Date();
      const service = makeReviewService(tx, {
        settings: { maxPerCustomerPerDay: 2 },
        now: () => clock,
      });
      const first = await service.submit(customer.id, input(a.id));
      await service.submit(customer.id, input(b.id));
      await rejectsWith(service.submit(customer.id, input(c.id)), "REVIEW_RATE_LIMITED");
      await rejectsWith(
        service.edit(customer.id, first.id, { rating: 2, body: BODY }),
        "REVIEW_RATE_LIMITED",
      );
      // a doua zi, limita se resetează
      clock = new Date(clock.getTime() + 25 * 3_600_000);
      await service.submit(customer.id, input(c.id));
    });
  });
});

describe("editare și ștergere (doar recenzia proprie)", () => {
  it("editarea unei recenzii aprobate o readuce în așteptare și o scoate din sumar; răspunsul rămâne", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const review = await createApprovedReview(tx, {
        productId: product.id,
        customerId: customer.id,
        rating: 5,
      });
      await tx.review.update({
        where: { id: review.id },
        data: { reply: "Mulțumim!", repliedAt: new Date(), repliedById: "staff_1" },
      });
      expect((await readSummary(tx, product.id)).count).toBe(1);
      const changes: string[] = [];
      const service = makeReviewService(tx, { onPublicChange: (id) => void changes.push(id) });
      const result = await service.edit(customer.id, review.id, {
        rating: 4,
        body: `${BODY} Actualizat.`,
      });
      expect(result.status).toBe("pending");
      const row = await tx.review.findUniqueOrThrow({ where: { id: review.id } });
      expect(row).toMatchObject({
        status: "pending",
        rating: 4,
        moderatedAt: null,
        moderatedById: null,
      });
      expect(row.reply).toBe("Mulțumim!");
      expect(row.editedAt).not.toBeNull();
      const summary = await readSummary(tx, product.id);
      expect(summary.count).toBe(0);
      expect(summary.averageTenths).toBeNull();
      expect(changes).toEqual([product.id]);
    });
  });

  it("editarea uneia respinse o readuce în așteptare, fără motiv", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const review = await tx.review.create({
        select: { id: true },
        data: {
          productId: product.id,
          customerId: customer.id,
          rating: 1,
          body: BODY,
          displayName: "Maria P.",
          status: "rejected",
          rejectionReason: "spam",
          moderatedAt: new Date(),
          moderatedById: "staff_1",
        },
      });
      await makeReviewService(tx).edit(customer.id, review.id, {
        rating: 1,
        body: `${BODY} Fără link.`,
      });
      expect(await tx.review.findUniqueOrThrow({ where: { id: review.id } })).toMatchObject({
        status: "pending",
        rejectionReason: null,
        moderatedAt: null,
      });
    });
  });

  it("editare fără nicio schimbare reală: recenzia aprobată rămâne aprobată", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const review = await createApprovedReview(tx, {
        productId: product.id,
        customerId: customer.id,
        rating: 4,
        body: BODY,
      });
      const result = await makeReviewService(tx).edit(customer.id, review.id, {
        rating: 4,
        body: `  ${BODY}  `,
      });
      expect(result.status).toBe("approved");
      expect((await readSummary(tx, product.id)).count).toBe(1);
    });
  });

  it("IDOR: clientul B nu poate edita, șterge sau citi recenzia clientului A", async () => {
    await run(async (tx) => {
      const a = await createCustomer(tx);
      const b = await createCustomer(tx);
      const product = await createProduct(tx);
      const review = await createApprovedReview(tx, {
        productId: product.id,
        customerId: a.id,
        rating: 5,
      });
      const service = makeReviewService(tx);
      await rejectsWith(
        service.edit(b.id, review.id, { rating: 1, body: BODY }),
        "REVIEW_NOT_FOUND",
      );
      await rejectsWith(service.deleteOwn(b.id, review.id), "REVIEW_NOT_FOUND");
      expect(await service.getOwn(b.id, review.id)).toBeNull();
      expect(await service.listOwn(b.id)).toEqual([]);
      // recenzia lui A e neatinsă
      expect(await tx.review.findUniqueOrThrow({ where: { id: review.id } })).toMatchObject({
        status: "approved",
        rating: 5,
      });
      expect((await readSummary(tx, product.id)).count).toBe(1);
      // o recenzie inexistentă răspunde la fel ca una străină
      await rejectsWith(service.deleteOwn(a.id, "nu-exista"), "REVIEW_NOT_FOUND");
    });
  });

  it("ștergerea recenziei proprii o scoate și din sumar", async () => {
    await run(async (tx) => {
      const a = await createCustomer(tx);
      const b = await createCustomer(tx);
      const product = await createProduct(tx);
      const mine = await createApprovedReview(tx, {
        productId: product.id,
        customerId: a.id,
        rating: 2,
      });
      await createApprovedReview(tx, { productId: product.id, customerId: b.id, rating: 4 });
      expect((await readSummary(tx, product.id)).averageTenths).toBe(30);
      const changes: string[] = [];
      await makeReviewService(tx, { onPublicChange: (id) => void changes.push(id) }).deleteOwn(
        a.id,
        mine.id,
      );
      expect(await tx.review.count({ where: { id: mine.id } })).toBe(0);
      const summary = await readSummary(tx, product.id);
      expect(summary).toMatchObject({ count: 1, ratingSum: 4, averageTenths: 40 });
      expect(summary).toEqual(await recomputeSummary(tx, product.id));
      expect(changes).toEqual([product.id]);
    });
  });
});

describe("listele clientului", () => {
  it("«Recenziile mele»: stare, motiv la respinse, răspuns doar la aprobate", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const [a, b, c] = [await createProduct(tx), await createProduct(tx), await createProduct(tx)];
      const approved = await createApprovedReview(tx, {
        productId: a.id,
        customerId: customer.id,
        rating: 5,
      });
      await tx.review.update({
        where: { id: approved.id },
        data: { reply: "Mulțumim!", repliedAt: new Date(), repliedById: "s1" },
      });
      await tx.review.create({
        data: {
          productId: b.id,
          customerId: customer.id,
          rating: 1,
          body: BODY,
          displayName: "Maria P.",
          status: "rejected",
          rejectionReason: "abusive",
          moderatedAt: new Date(),
          moderatedById: "s1",
          reply: "Răspuns pe una respinsă",
          repliedAt: new Date(),
          repliedById: "s1",
        },
      });
      await tx.review.create({
        data: {
          productId: c.id,
          customerId: customer.id,
          rating: 3,
          body: BODY,
          displayName: "Maria P.",
        },
      });
      const own = await makeReviewService(tx).listOwn(customer.id);
      expect(own).toHaveLength(3);
      const byProduct = new Map(own.map((review) => [review.productId, review]));
      expect(byProduct.get(a.id)).toMatchObject({
        status: "approved",
        reply: "Mulțumim!",
        rejectionReason: null,
      });
      expect(byProduct.get(b.id)).toMatchObject({
        status: "rejected",
        rejectionReason: "abusive",
        reply: null,
      });
      expect(byProduct.get(c.id)).toMatchObject({ status: "pending", reply: null });
    });
  });

  it("«De evaluat»: produse livrate, neevaluate, active; fără cele anulate sau deja evaluate", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const delivered = await createProduct(tx);
      const reviewed = await createProduct(tx);
      const undelivered = await createProduct(tx);
      const cancelled = await createProduct(tx);
      const archived = await createProduct(tx, { status: "archived" });
      const mk = (variantId: string, over: Record<string, unknown> = {}) =>
        createOrder(tx, {
          customerId: customer.id,
          email: customer.email,
          products: [{ variantId }],
          deliveredAt: daysAgo(2),
          ...over,
        });
      await mk(delivered.variantId, { placedAt: daysAgo(5) });
      await mk(reviewed.variantId, { placedAt: daysAgo(6) });
      await mk(undelivered.variantId, { deliveredAt: undefined, fulfillmentStatus: "unfulfilled" });
      await mk(cancelled.variantId, { status: "cancelled", fulfillmentStatus: "cancelled" });
      await mk(archived.variantId);
      const service = makeReviewService(tx);
      await service.submit(customer.id, input(reviewed.id));
      const list = await service.listToReview(customer.id);
      expect(list.map((item) => item.productId)).toEqual([delivered.id]);
      expect(await service.listToReview("alt-client")).toEqual([]);
    });
  });

  it("canWrite: da / deja scrisă / nu", async () => {
    await run(async (tx) => {
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const service = makeReviewService(tx);
      expect(await service.canWrite(customer.id, product.id)).toBe("yes");
      await service.submit(customer.id, input(product.id));
      expect(await service.canWrite(customer.id, product.id)).toBe("already");
      expect(await service.canWrite(customer.id, "nu-exista")).toBe("no");
      const unverified = await createCustomer(tx, { emailVerified: false });
      expect(await service.canWrite(unverified.id, product.id)).toBe("no");
    });
  });
});

describe("citirea publică", () => {
  const FORBIDDEN_KEYS = [
    "customerId",
    "orderId",
    "email",
    "status",
    "rejectionReason",
    "moderatedById",
    "repliedById",
  ];

  it("doar recenziile aprobate, doar câmpurile publice", async () => {
    await run(async (tx) => {
      const product = await createProduct(tx);
      const approvedCustomer = await createCustomer(tx);
      const pendingCustomer = await createCustomer(tx);
      const rejectedCustomer = await createCustomer(tx);
      const approved = await createApprovedReview(tx, {
        productId: product.id,
        customerId: approvedCustomer.id,
        rating: 4,
        body: "Aprobată și vizibilă.",
      });
      await tx.review.update({
        where: { id: approved.id },
        data: { reply: "Mulțumim!", repliedAt: new Date(), repliedById: "staff_1" },
      });
      await tx.review.create({
        data: {
          productId: product.id,
          customerId: pendingCustomer.id,
          rating: 1,
          body: "În așteptare, invizibilă.",
          displayName: "P. P.",
        },
      });
      await tx.review.create({
        data: {
          productId: product.id,
          customerId: rejectedCustomer.id,
          rating: 1,
          body: "Respinsă, invizibilă.",
          displayName: "R. R.",
          status: "rejected",
          rejectionReason: "spam",
          moderatedAt: new Date(),
          moderatedById: "s1",
        },
      });
      const page = await listPublicReviews(tx, product.id, {
        sort: "newest",
        page: 1,
        pageSize: 10,
      });
      expect(page.total).toBe(1);
      expect(page.items).toHaveLength(1);
      expect(page.items[0]).toMatchObject({
        id: approved.id,
        rating: 4,
        body: "Aprobată și vizibilă.",
        displayName: "Maria P.",
        reply: { text: "Mulțumim!" },
      });
      expect(page.summary).toMatchObject({ count: 1, ratingSum: 4, averageTenths: 40 });
      const json = JSON.stringify(page);
      for (const key of FORBIDDEN_KEYS) expect(json, key).not.toContain(`"${key}"`);
      expect(json).not.toContain(approvedCustomer.email);
      expect(json).not.toContain(approvedCustomer.id);
      expect(json).not.toContain("invizibilă");
    });
  });

  it("sortare (cele mai noi, cele mai bune, cele mai slabe) și paginare", async () => {
    await run(async (tx) => {
      const product = await createProduct(tx);
      const ratings = [3, 5, 1, 4, 2];
      for (const [index, rating] of ratings.entries()) {
        const customer = await createCustomer(tx);
        const review = await createApprovedReview(tx, {
          productId: product.id,
          customerId: customer.id,
          rating,
        });
        await tx.review.update({
          where: { id: review.id },
          data: { createdAt: daysAgo(ratings.length - index) },
        });
      }
      const get = (sort: "newest" | "best" | "worst", page: number, pageSize = 2) =>
        listPublicReviews(tx, product.id, { sort, page, pageSize }).then((r) =>
          r.items.map((i) => i.rating),
        );
      // createdAt crește cu indexul: cea mai nouă are ratingul 2
      expect(await get("newest", 1)).toEqual([2, 4]);
      expect(await get("newest", 2)).toEqual([1, 5]);
      expect(await get("best", 1)).toEqual([5, 4]);
      expect(await get("worst", 1)).toEqual([1, 2]);
      expect(await get("best", 3)).toEqual([1]);
      const beyond = await listPublicReviews(tx, product.id, {
        sort: "newest",
        page: 99,
        pageSize: 2,
      });
      expect(beyond.page).toBe(3);
      expect(beyond.pageCount).toBe(3);
    });
  });

  it("produs fără recenzii: listă goală și sumar gol", async () => {
    await run(async (tx) => {
      const product = await createProduct(tx);
      const page = await listPublicReviews(tx, product.id, {
        sort: "newest",
        page: 1,
        pageSize: 10,
      });
      expect(page).toMatchObject({ total: 0, items: [], pageCount: 1 });
      expect(page.summary).toMatchObject({ count: 0, averageTenths: null });
    });
  });
});
