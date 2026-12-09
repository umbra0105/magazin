import { afterAll, describe, expect, it } from "vitest";
import { getDb, type Prisma } from "@ecom/db";
import { createCustomer, createOrder, createProduct, uid } from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";

/**
 * Faza 17b, schema recenziilor, pe Postgres real. Fiecare constrângere are un test care o încalcă, iar CHECK-urile compuse au și
 * cazul «una setată, una nulă» (un CHECK cu rezultat NULL TRECE). O instrucțiune refuzată anulează tranzacția Postgres, de
 * aceea fiecare refuz e ULTIMA operație a tranzacției lui. Fără date de seed: totul se creează aici (tranzacție anulată).
 */
const db = getDb();

afterAll(async () => {
  await db.$disconnect();
});

const rejects = (fn: (tx: TestTx) => Promise<unknown>, pattern: RegExp): Promise<void> =>
  expect(
    inRolledBackTransaction(db, async (tx) => {
      await fn(tx);
      await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
    }),
  ).rejects.toThrow(pattern);

const accepts = (fn: (tx: TestTx) => Promise<unknown>) =>
  inRolledBackTransaction(db, async (tx) => {
    await fn(tx);
    await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  });

const now = () => new Date();

type ReviewData = Prisma.ReviewUncheckedCreateInput;

/** O recenzie validă, în așteptare; `over` o strică într-un singur loc. */
async function reviewData(tx: TestTx, over: Record<string, unknown> = {}): Promise<ReviewData> {
  const customer = await createCustomer(tx);
  const product = await createProduct(tx);
  return {
    productId: product.id,
    customerId: customer.id,
    rating: 4,
    body: "Pompa merge foarte bine și e liniștită.",
    displayName: "Maria P.",
    ...over,
  } as ReviewData;
}

const decided = (status: "approved" | "rejected") => ({
  status,
  moderatedAt: now(),
  moderatedById: `staff_${uid()}`,
  ...(status === "rejected" && { rejectionReason: "spam" }),
});

describe("review: forme valide", () => {
  it.each([
    ["în așteptare, doar cu text", {}],
    ["cu titlu", { title: "Excelentă" }],
    ["aprobată", decided("approved")],
    ["respinsă, cu motiv", decided("rejected")],
    ["cu insignă și comandă", { isVerified: true }],
    ["1 stea", { rating: 1 }],
    ["5 stele", { rating: 5 }],
    [
      "aprobată, cu răspuns",
      { ...decided("approved"), reply: "Mulțumim!", repliedAt: now(), repliedById: "staff_1" },
    ],
  ])("%s", async (_name, over) => {
    await accepts(async (tx) => {
      await tx.review.create({ data: await reviewData(tx, over) });
    });
  });
});

describe("review: constrângeri", () => {
  it.each([[0], [6], [-1]])("rating %i e refuzat", async (rating) => {
    await rejects(async (tx) => {
      await tx.review.create({ data: await reviewData(tx, { rating }) });
    }, /review_rating_check/);
  });

  it("titlul de peste 100 de caractere sau gol e refuzat", async () => {
    await rejects(async (tx) => {
      await tx.review.create({ data: await reviewData(tx, { title: "a".repeat(101) }) });
    }, /review_title_check/);
    await rejects(async (tx) => {
      await tx.review.create({ data: await reviewData(tx, { title: "   " }) });
    }, /review_title_check/);
  });

  it("textul gol sau doar din spații e refuzat", async () => {
    await rejects(async (tx) => {
      await tx.review.create({ data: await reviewData(tx, { body: "  " }) });
    }, /review_body_check/);
  });

  it("numele afișat gol e refuzat", async () => {
    await rejects(async (tx) => {
      await tx.review.create({ data: await reviewData(tx, { displayName: "" }) });
    }, /review_display_name_check/);
  });

  it("starea necunoscută e refuzată", async () => {
    await rejects(async (tx) => {
      await tx.review.create({ data: await reviewData(tx, { status: "published" }) });
      // o stare în afara listei încalcă și regulile derivate (decizie, motiv): Postgres le raportează pe prima din ordine
    }, /review_status_check|review_moderation_check|review_rejection_check/);
  });

  it("respinsă fără motiv e refuzată", async () => {
    await rejects(async (tx) => {
      await tx.review.create({
        data: await reviewData(tx, { ...decided("rejected"), rejectionReason: null }),
      });
    }, /review_rejection_check/);
  });

  it("motiv de respingere în afara listei fixe e refuzat", async () => {
    await rejects(async (tx) => {
      await tx.review.create({
        data: await reviewData(tx, { ...decided("rejected"), rejectionReason: "prea_negativa" }),
      });
    }, /review_rejection_check/);
  });

  it.each([["pending"], ["approved"]])(
    "motiv de respingere pe o recenzie %s e refuzat",
    async (status) => {
      await rejects(async (tx) => {
        const base = status === "approved" ? decided("approved") : {};
        await tx.review.create({
          data: await reviewData(tx, { ...base, rejectionReason: "spam" }),
        });
      }, /review_rejection_check/);
    },
  );

  it("aprobată fără decizie consemnată (ambele nule) e refuzată", async () => {
    await rejects(async (tx) => {
      await tx.review.create({ data: await reviewData(tx, { status: "approved" }) });
    }, /review_moderation_check/);
  });

  it("decizie pe jumătate: moderatedAt setat, moderatedById nul e refuzată", async () => {
    await rejects(async (tx) => {
      await tx.review.create({
        data: await reviewData(tx, { status: "approved", moderatedAt: now(), moderatedById: null }),
      });
    }, /review_moderation_check/);
  });

  it("decizie pe jumătate: moderatedById setat, moderatedAt nul e refuzată", async () => {
    await rejects(async (tx) => {
      await tx.review.create({
        data: await reviewData(tx, { status: "approved", moderatedAt: null, moderatedById: "s1" }),
      });
    }, /review_moderation_check/);
  });

  it("în așteptare cu o decizie consemnată e refuzată", async () => {
    await rejects(async (tx) => {
      await tx.review.create({
        data: await reviewData(tx, { moderatedAt: now(), moderatedById: "s1" }),
      });
    }, /review_moderation_check/);
  });

  it.each([
    ["reply setat, restul nul", { reply: "Mulțumim!" }],
    ["repliedAt setat, restul nul", { repliedAt: now() }],
    ["repliedById setat, restul nul", { repliedById: "s1" }],
    ["reply nul, celelalte două setate", { repliedAt: now(), repliedById: "s1" }],
    ["reply și repliedAt, fără repliedById", { reply: "Da", repliedAt: now() }],
    ["reply și repliedById, fără repliedAt", { reply: "Da", repliedById: "s1" }],
  ])("răspuns pe jumătate (%s) e refuzat", async (_name, over) => {
    await rejects(async (tx) => {
      await tx.review.create({ data: await reviewData(tx, { ...decided("approved"), ...over }) });
    }, /review_reply_check/);
  });

  it("răspuns de peste 1000 de caractere sau gol e refuzat", async () => {
    for (const reply of ["a".repeat(1_001), "  "]) {
      await rejects(async (tx) => {
        await tx.review.create({
          data: await reviewData(tx, {
            ...decided("approved"),
            reply,
            repliedAt: now(),
            repliedById: "s1",
          }),
        });
      }, /review_reply_check/);
    }
  });

  it("o a doua recenzie a aceluiași client pe același produs e refuzată", async () => {
    await rejects(async (tx) => {
      const first = await reviewData(tx);
      await tx.review.create({ data: first });
      await tx.review.create({ data: { ...first, body: "A doua" } });
    }, /review_customerId_productId_key/);
  });

  it("același client poate scrie pe produse diferite, iar produsul are recenzii de la clienți diferiți", async () => {
    await accepts(async (tx) => {
      const first = await reviewData(tx);
      await tx.review.create({ data: first });
      const other = await createProduct(tx);
      await tx.review.create({ data: { ...first, productId: other.id } });
      const customer = await createCustomer(tx);
      await tx.review.create({ data: { ...first, customerId: customer.id } });
    });
  });

  it("produsul inexistent sau clientul inexistent e refuzat de cheia străină", async () => {
    await rejects(async (tx) => {
      await tx.review.create({ data: await reviewData(tx, { productId: "nu-exista" }) });
    }, /review_productId_fkey/);
    await rejects(async (tx) => {
      await tx.review.create({ data: await reviewData(tx, { customerId: "nu-exista" }) });
    }, /review_customerId_fkey/);
  });

  it("ștergerea produsului șterge recenziile și sumarul lui", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const data = await reviewData(tx);
      await tx.review.create({ data });
      await tx.productReviewSummary.create({
        data: { productId: data.productId, approvedCount: 0 },
      });
      await tx.product.delete({ where: { id: data.productId } });
      expect(await tx.review.count({ where: { productId: data.productId } })).toBe(0);
      expect(await tx.productReviewSummary.count({ where: { productId: data.productId } })).toBe(0);
    });
  });
});

describe("product_review_summary", () => {
  const summary = (productId: string, over: Record<string, number> = {}) => ({
    productId,
    approvedCount: 3,
    ratingSum: 12,
    count1: 0,
    count2: 0,
    count3: 1,
    count4: 1,
    count5: 1,
    ...over,
  });

  it("forme valide: gol și cu recenzii", async () => {
    await accepts(async (tx) => {
      const a = await createProduct(tx);
      const b = await createProduct(tx);
      await tx.productReviewSummary.create({ data: { productId: a.id } });
      await tx.productReviewSummary.create({ data: summary(b.id) });
    });
  });

  it("numărul total diferit de suma pe stele e refuzat", async () => {
    await rejects(async (tx) => {
      const p = await createProduct(tx);
      await tx.productReviewSummary.create({ data: summary(p.id, { approvedCount: 4 }) });
    }, /product_review_summary_count_check/);
  });

  it("suma stelelor diferită de cea ponderată e refuzată", async () => {
    await rejects(async (tx) => {
      const p = await createProduct(tx);
      await tx.productReviewSummary.create({ data: summary(p.id, { ratingSum: 13 }) });
    }, /product_review_summary_sum_check/);
  });

  it("numărătoare negativă e refuzată", async () => {
    await rejects(async (tx) => {
      const p = await createProduct(tx);
      // totalurile se potrivesc (−1 + 3 = 2; −1 + 15 = 14): doar semnul unei numărători e greșit
      await tx.productReviewSummary.create({
        data: summary(p.id, {
          approvedCount: 2,
          ratingSum: 14,
          count1: -1,
          count2: 0,
          count3: 0,
          count4: 0,
          count5: 3,
        }),
      });
    }, /product_review_summary_nonnegative_check/);
  });

  it("un singur sumar pe produs (cheia primară)", async () => {
    await rejects(async (tx) => {
      const p = await createProduct(tx);
      await tx.productReviewSummary.create({ data: { productId: p.id } });
      await tx.productReviewSummary.create({ data: { productId: p.id } });
    }, /product_review_summary_pkey/);
  });
});

describe("review_request", () => {
  async function requestData(tx: TestTx, over: Record<string, unknown> = {}) {
    const customer = await createCustomer(tx);
    const product = await createProduct(tx);
    const order = await createOrder(tx, {
      customerId: customer.id,
      email: customer.email,
      products: [{ variantId: product.variantId }],
    });
    return { orderId: order.id, customerId: customer.id, ...over };
  }

  it.each([
    ["în coadă", {}],
    ["trimisă", { status: "sent", sentAt: now() }],
    ["omisă, cu motiv", { status: "skipped", skipReason: "opted_out" }],
  ])("formă validă: %s", async (_name, over) => {
    await accepts(async (tx) => {
      await tx.reviewRequest.create({ data: await requestData(tx, over) });
    });
  });

  it("starea necunoscută e refuzată", async () => {
    await rejects(async (tx) => {
      await tx.reviewRequest.create({ data: await requestData(tx, { status: "failed" }) });
    }, /review_request_status_check/);
  });

  it("omisă fără motiv e refuzată", async () => {
    await rejects(async (tx) => {
      await tx.reviewRequest.create({ data: await requestData(tx, { status: "skipped" }) });
    }, /review_request_skip_check/);
  });

  it.each([["queued"], ["sent"]])("motiv de omitere pe o cerere %s e refuzat", async (status) => {
    await rejects(async (tx) => {
      const sent = status === "sent" ? { sentAt: now() } : {};
      await tx.reviewRequest.create({
        data: await requestData(tx, { status, skipReason: "opted_out", ...sent }),
      });
    }, /review_request_skip_check/);
  });

  it("trimisă fără moment de trimitere (una setată, una nulă) e refuzată", async () => {
    await rejects(async (tx) => {
      await tx.reviewRequest.create({ data: await requestData(tx, { status: "sent" }) });
    }, /review_request_sent_check/);
  });

  it.each([
    ["queued", {}],
    ["skipped", { skipReason: "opted_out" }],
  ])("moment de trimitere pe o cerere %s e refuzat", async (status, extra) => {
    await rejects(async (tx) => {
      await tx.reviewRequest.create({
        data: await requestData(tx, { status, sentAt: now(), ...extra }),
      });
    }, /review_request_sent_check/);
  });

  it("a doua cerere pentru aceeași comandă e refuzată (una singură pe comandă)", async () => {
    await rejects(async (tx) => {
      const data = await requestData(tx);
      await tx.reviewRequest.create({ data });
      await tx.reviewRequest.create({ data });
    }, /review_request_orderId_key/);
  });
});

describe("review_request_opt_out", () => {
  it("un singur rând pe client", async () => {
    await rejects(async (tx) => {
      const customer = await createCustomer(tx);
      await tx.reviewRequestOptOut.create({ data: { customerId: customer.id } });
      await tx.reviewRequestOptOut.create({ data: { customerId: customer.id } });
    }, /review_request_opt_out_customerId_key/);
  });

  it("clientul inexistent e refuzat", async () => {
    await rejects(async (tx) => {
      await tx.reviewRequestOptOut.create({ data: { customerId: "nu-exista" } });
    }, /review_request_opt_out_customerId_fkey/);
  });
});
