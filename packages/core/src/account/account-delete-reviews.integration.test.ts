import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { listPublicReviews } from "../reviews/review-public";
import { readSummary, recomputeSummary } from "../reviews/review-summary";
import { createApprovedReview, createCustomer, createProduct } from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { anonymizeAccount, anonymizedEmail } from "./account-delete";

/**
 * Faza 17b: ștergerea contului (anonimizare) șterge TOATE recenziile clientului (în așteptare, aprobate, respinse), cu răspunsurile
 * magazinului, în aceeași tranzacție; sumarul fiecărui produs afectat se reface în aceeași tranzacție. Decizia utilizatorului
 * (varianta A, 2026-12-09). Ceas injectat, totul în tranzacție anulată.
 */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});
const NOW = new Date();
const run = (fn: (tx: TestTx) => Promise<void>) => inRolledBackTransaction(db, fn);
const accountOf = (c: { id: string; email: string }) => ({
  id: c.id,
  email: c.email,
  emailVerified: true,
  anonymizedAt: null,
});

async function write(
  tx: TestTx,
  customerId: string,
  productId: string,
  status: "pending" | "approved" | "rejected",
  rating = 4,
) {
  if (status === "approved") {
    const review = await createApprovedReview(tx, { productId, customerId, rating });
    await tx.review.update({
      where: { id: review.id },
      data: { reply: "Mulțumim!", repliedAt: new Date(), repliedById: "staff_1" },
    });
    return review.id;
  }
  const review = await tx.review.create({
    select: { id: true },
    data: {
      productId,
      customerId,
      rating,
      body: "Recenzie de probă, suficient de lungă.",
      displayName: "Maria P.",
      ...(status === "rejected" && {
        status: "rejected",
        rejectionReason: "spam",
        moderatedAt: new Date(),
        moderatedById: "staff_1",
      }),
    },
  });
  return review.id;
}

describe("ștergerea contului și recenziile", () => {
  it("șterge recenziile în toate cele trei stări, pe mai multe produse, cu răspunsuri, și reface sumarul fiecărui produs", async () => {
    await run(async (tx) => {
      const me = await createCustomer(tx);
      const other = await createCustomer(tx);
      const [a, b, c] = [await createProduct(tx), await createProduct(tx), await createProduct(tx)];
      const mine = [
        await write(tx, me.id, a.id, "approved", 5),
        await write(tx, me.id, b.id, "pending"),
        await write(tx, me.id, c.id, "rejected"),
      ];
      // alt client are recenzii pe aceleași produse: rămân neatinse, iar sumarul lor se recalculează
      const theirs = await write(tx, other.id, a.id, "approved", 2);
      expect((await readSummary(tx, a.id)).count).toBe(2);
      const result = await anonymizeAccount(tx, accountOf(me), NOW);
      expect(result.deletedReviews).toBe(3);
      expect([...result.productIds].sort()).toEqual([a.id, b.id, c.id].sort());
      expect(await tx.review.count({ where: { id: { in: mine } } })).toBe(0);
      expect(await tx.review.count({ where: { customerId: me.id } })).toBe(0);
      expect(await tx.review.findUnique({ where: { id: theirs } })).not.toBeNull();
      for (const productId of [a.id, b.id, c.id]) {
        expect(await readSummary(tx, productId)).toEqual(await recomputeSummary(tx, productId));
      }
      expect(await readSummary(tx, a.id)).toMatchObject({
        count: 1,
        ratingSum: 2,
        averageTenths: 20,
      });
      // recenzia aprobată a clientului dispare din vitrină
      const page = await listPublicReviews(tx, a.id, { sort: "newest", page: 1, pageSize: 10 });
      expect(page.items.map((item) => item.id)).toEqual([theirs]);
      // contul e anonimizat în aceeași operație
      expect((await tx.user.findUniqueOrThrow({ where: { id: me.id } })).email).toBe(
        anonymizedEmail(me.id),
      );
    });
  });

  it("un client fără recenzii: nimic de șters, nicio atingere a sumarelor", async () => {
    await run(async (tx) => {
      const me = await createCustomer(tx);
      const other = await createCustomer(tx);
      const product = await createProduct(tx);
      await write(tx, other.id, product.id, "approved", 3);
      const before = await readSummary(tx, product.id);
      const result = await anonymizeAccount(tx, accountOf(me), NOW);
      expect(result).toEqual({ deletedReviews: 0, productIds: [] });
      expect(await readSummary(tx, product.id)).toEqual(before);
    });
  });

  it("ștergerea contului altui client nu atinge recenziile lui", async () => {
    await run(async (tx) => {
      const me = await createCustomer(tx);
      const other = await createCustomer(tx);
      const product = await createProduct(tx);
      const kept = await write(tx, other.id, product.id, "approved", 5);
      await anonymizeAccount(tx, accountOf(me), NOW);
      expect(await tx.review.findUnique({ where: { id: kept } })).toMatchObject({
        status: "approved",
        reply: "Mulțumim!",
      });
      expect((await readSummary(tx, product.id)).count).toBe(1);
    });
  });

  it("o eroare la jumătatea ștergerii nu lasă nimic pe jumătate: recenziile, sumarul și contul rămân neschimbate", async () => {
    await run(async (tx) => {
      const me = await createCustomer(tx);
      const [a, b] = [await createProduct(tx), await createProduct(tx)];
      await write(tx, me.id, a.id, "approved", 5);
      await write(tx, me.id, b.id, "pending");
      const sumBefore = await readSummary(tx, a.id);
      // adresa de înlocuire e deja luată: actualizarea finală a contului pică DUPĂ ștergerea recenziilor
      await tx.user.create({
        data: {
          id: `zz_${me.id}`,
          name: "Ocupant",
          email: anonymizedEmail(me.id),
          emailVerified: true,
        },
      });
      await expect(anonymizeAccount(tx, accountOf(me), NOW)).rejects.toThrow();
      expect(await tx.review.count({ where: { customerId: me.id } })).toBe(2);
      expect(await readSummary(tx, a.id)).toEqual(sumBefore);
      expect((await tx.user.findUniqueOrThrow({ where: { id: me.id } })).anonymizedAt).toBeNull();
    });
  });

  it("ștergerea refuzată (cont cu rol de administrare) nu șterge nicio recenzie", async () => {
    await run(async (tx) => {
      const me = await createCustomer(tx);
      const product = await createProduct(tx);
      await write(tx, me.id, product.id, "approved");
      const role = await tx.role.create({
        data: { key: `r_${me.id}`, name: "Rol de probă", isSystem: false },
      });
      await tx.userRole.create({ data: { userId: me.id, roleId: role.id } });
      await expect(anonymizeAccount(tx, accountOf(me), NOW)).rejects.toMatchObject({
        code: "ACCOUNT_DELETE_BLOCKED",
      });
      expect(await tx.review.count({ where: { customerId: me.id } })).toBe(1);
    });
  });

  it("a doua ștergere a aceluiași cont e idempotentă și nu mai găsește recenzii", async () => {
    await run(async (tx) => {
      const me = await createCustomer(tx);
      const product = await createProduct(tx);
      await write(tx, me.id, product.id, "approved");
      expect((await anonymizeAccount(tx, accountOf(me), NOW)).deletedReviews).toBe(1);
      expect(await anonymizeAccount(tx, accountOf(me), NOW)).toEqual({
        deletedReviews: 0,
        productIds: [],
      });
    });
  });
});
