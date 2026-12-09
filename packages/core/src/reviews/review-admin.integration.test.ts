import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { ForbiddenError, UnauthenticatedError } from "@ecom/shared";
import { AuditService } from "../audit/audit-service";
import { DEFAULT_ROLES, PERMISSION_KEYS } from "../rbac/catalog";
import { can } from "../rbac/can";
import { roleSubject } from "../test-utils/cms-fixtures";
import { MemoryAudit } from "../test-utils/memory-audit";
import {
  createApprovedReview,
  createCustomer,
  createOrder,
  createProduct,
  daysAgo,
} from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { REVIEW_REJECTION_REASONS } from "./constants";
import { ReviewAdminService } from "./review-admin";
import { ReviewError } from "./review-errors";
import { containsLink, LINK_SQL_PATTERN } from "./review-text";
import { readSummary, recomputeSummary } from "./review-summary";

/**
 * Faza 17b, moderarea din admin, pe Postgres real (tranzacție anulată): permisiunile se verifică în serviciu, jurnalul nu primește
 * niciodată textul recenziei sau al răspunsului, filtrele și contoarele, detaliul fără date personale în plus. Fără seed.
 */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const owner = roleSubject("owner");
const moderator = roleSubject("support");
const reader = roleSubject("support", ["admin.access", "reviews.read"]);
const nobody = roleSubject("warehouse");

function world(tx: TestTx) {
  const audit = new MemoryAudit();
  const changed: string[] = [];
  const service = new ReviewAdminService({
    db: tx,
    audit: new AuditService(audit),
    onPublicChange: (productId) => void changed.push(productId),
  });
  return { service, audit, changed };
}

async function pendingReview(
  tx: TestTx,
  over: { rating?: number; body?: string; title?: string; productId?: string } = {},
) {
  const customer = await createCustomer(tx);
  const product = over.productId ? { id: over.productId } : await createProduct(tx);
  const review = await tx.review.create({
    select: { id: true },
    data: {
      productId: product.id,
      customerId: customer.id,
      rating: over.rating ?? 4,
      body: over.body ?? "Recenzie de probă, suficient de lungă.",
      title: over.title ?? null,
      displayName: "Maria P.",
    },
  });
  return { id: review.id, productId: product.id, customerId: customer.id };
}

describe("permisiuni (verificate în serviciu)", () => {
  it("matricea rolurilor implicite: Owner, Admin, Manager și Suport au ambele permisiuni; celelalte niciuna", () => {
    const expected: Record<string, boolean> = {
      owner: true,
      admin: true,
      manager: true,
      support: true,
      editor: false,
      warehouse: false,
      accountant: false,
    };
    for (const role of DEFAULT_ROLES) {
      const subject = roleSubject(role.key);
      expect(can(subject, "reviews.read"), `${role.key} reviews.read`).toBe(expected[role.key]);
      expect(can(subject, "reviews.moderate"), `${role.key} reviews.moderate`).toBe(
        expected[role.key],
      );
    }
    expect(Object.keys(expected).sort()).toEqual(DEFAULT_ROLES.map((role) => role.key).sort());
    expect(PERMISSION_KEYS).toEqual(expect.arrayContaining(["reviews.read", "reviews.moderate"]));
  });

  it("fără sesiune: neautentificat; fără permisiune: interzis; citirea nu dă dreptul de scriere", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = world(tx);
      const review = await pendingReview(tx);
      await expect(service.list(null, {})).rejects.toBeInstanceOf(UnauthenticatedError);
      await expect(service.approve(null, review.id)).rejects.toBeInstanceOf(UnauthenticatedError);
      for (const subject of [nobody, roleSubject("editor"), roleSubject("accountant")]) {
        await expect(service.list(subject, {})).rejects.toBeInstanceOf(ForbiddenError);
        await expect(service.get(subject, review.id)).rejects.toBeInstanceOf(ForbiddenError);
        await expect(service.pendingCount(subject)).rejects.toBeInstanceOf(ForbiddenError);
        await expect(service.approve(subject, review.id)).rejects.toBeInstanceOf(ForbiddenError);
      }
      // doar `reviews.read`: vede, dar nu scrie
      expect((await service.list(reader, {})).total).toBeGreaterThanOrEqual(1);
      await expect(service.approve(reader, review.id)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.reject(reader, review.id, "spam")).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(service.reply(reader, review.id, "Mulțumim")).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(service.deleteReply(reader, review.id)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(service.delete(reader, review.id)).rejects.toBeInstanceOf(ForbiddenError);
      // nimic nu s-a schimbat
      expect(await tx.review.findUniqueOrThrow({ where: { id: review.id } })).toMatchObject({
        status: "pending",
        reply: null,
      });
    });
  });
});

describe("acțiuni", () => {
  it("aprobă: recenzia intră în sumar, audit fără text, invalidarea produsului", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, audit, changed } = world(tx);
      const review = await pendingReview(tx, { rating: 5 });
      await service.approve(moderator, review.id);
      expect(await tx.review.findUniqueOrThrow({ where: { id: review.id } })).toMatchObject({
        status: "approved",
        moderatedById: moderator.userId,
      });
      expect((await readSummary(tx, review.productId)).count).toBe(1);
      expect(changed).toEqual([review.productId]);
      const rows = audit.for(review.id, "review.approve");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ entity: "review", actorId: moderator.userId });
      expect(rows[0]?.after).toEqual({ productId: review.productId, from: "pending" });
    });
  });

  it("respinge: motivul din lista fixă e obligatoriu; recenzia cu 1 stea se aprobă la fel ca oricare alta", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = world(tx);
      const negative = await pendingReview(tx, { rating: 1 });
      await service.approve(owner, negative.id); // fără nicio regulă după stele
      expect((await readSummary(tx, negative.productId)).averageTenths).toBe(10);
      const other = await pendingReview(tx);
      for (const reason of [undefined, "", "prea_negativa", "1_stea", 5, null]) {
        await expect(service.reject(owner, other.id, reason)).rejects.toMatchObject({
          code: "REVIEW_REASON_REQUIRED",
        });
      }
      for (const reason of REVIEW_REJECTION_REASONS) {
        const each = await pendingReview(tx);
        await service.reject(owner, each.id, reason);
        expect(
          (await tx.review.findUniqueOrThrow({ where: { id: each.id } })).rejectionReason,
        ).toBe(reason);
      }
      // retragerea unei recenzii aprobate o scoate din sumar
      await service.reject(owner, negative.id, "duplicate");
      expect((await readSummary(tx, negative.productId)).count).toBe(0);
    });
  });

  it("jurnalul nu primește niciodată textul recenziei sau al răspunsului (valori-santinelă)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, audit } = world(tx);
      const reviewSentinel = "SANTINELA-RECENZIE-9f3a";
      const replySentinel = "SANTINELA-RASPUNS-71bc";
      const review = await pendingReview(tx, {
        body: `Text cu ${reviewSentinel}, suficient de lung.`,
        title: reviewSentinel,
      });
      await service.approve(owner, review.id);
      await service.reply(owner, review.id, `Răspuns cu ${replySentinel}`);
      await service.reply(owner, review.id, `Răspuns nou cu ${replySentinel}`);
      await service.deleteReply(owner, review.id);
      await service.reject(owner, review.id, "spam");
      await service.delete(owner, review.id);
      expect(audit.rows.map((row) => row.action).sort()).toEqual(
        [
          "review.approve",
          "review.delete",
          "review.reject",
          "review.reply",
          "review.reply_delete",
          "review.reply_edit",
        ].sort(),
      );
      const everything = JSON.stringify(audit.rows);
      expect(everything).not.toContain(reviewSentinel);
      expect(everything).not.toContain(replySentinel);
      expect(everything).not.toContain("Text cu");
    });
  });

  it("răspuns: doar la o recenzie aprobată; text simplu, 1–1000 de caractere; editare și ștergere", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = world(tx);
      const pending = await pendingReview(tx);
      await expect(service.reply(owner, pending.id, "Mulțumim")).rejects.toMatchObject({
        code: "REVIEW_NOT_APPROVED",
      });
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const approved = await createApprovedReview(tx, {
        productId: product.id,
        customerId: customer.id,
        rating: 5,
      });
      for (const bad of ["", "   ", "a".repeat(1_001), undefined, 5]) {
        await expect(service.reply(owner, approved.id, bad)).rejects.toBeInstanceOf(ReviewError);
      }
      await expect(service.deleteReply(owner, approved.id)).rejects.toMatchObject({
        code: "REVIEW_NO_REPLY",
      });
      const sentinel = `<script>alert(1)</script> Mulțumim!`;
      await service.reply(owner, approved.id, `  ${sentinel}  `);
      const row = await tx.review.findUniqueOrThrow({ where: { id: approved.id } });
      expect(row.reply).toBe(sentinel); // text simplu: etichetele rămân text, nu se interpretează
      expect(row.repliedById).toBe(owner.userId);
      await service.reply(owner, approved.id, "Răspuns editat");
      expect((await tx.review.findUniqueOrThrow({ where: { id: approved.id } })).reply).toBe(
        "Răspuns editat",
      );
      await service.deleteReply(owner, approved.id);
      expect(await tx.review.findUniqueOrThrow({ where: { id: approved.id } })).toMatchObject({
        reply: null,
        repliedAt: null,
        repliedById: null,
      });
      await expect(service.reply(owner, "nu-exista", "x")).rejects.toMatchObject({
        code: "REVIEW_NOT_FOUND",
      });
    });
  });

  it("șterge definitiv și reface sumarul", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, changed } = world(tx);
      const product = await createProduct(tx);
      const a = await createApprovedReview(tx, {
        productId: product.id,
        customerId: (await createCustomer(tx)).id,
        rating: 5,
      });
      await createApprovedReview(tx, {
        productId: product.id,
        customerId: (await createCustomer(tx)).id,
        rating: 3,
      });
      await service.delete(owner, a.id);
      expect(await tx.review.count({ where: { id: a.id } })).toBe(0);
      const summary = await readSummary(tx, product.id);
      expect(summary).toMatchObject({ count: 1, ratingSum: 3, averageTenths: 30 });
      expect(summary).toEqual(await recomputeSummary(tx, product.id));
      expect(changed).toEqual([product.id]);
      await expect(service.delete(owner, a.id)).rejects.toMatchObject({ code: "REVIEW_NOT_FOUND" });
    });
  });

  it("o decizie refuzată (tranziție invalidă) nu scrie nimic în jurnal și nu invalidează nimic", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service, audit, changed } = world(tx);
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const approved = await createApprovedReview(tx, {
        productId: product.id,
        customerId: customer.id,
        rating: 5,
      });
      await expect(service.approve(owner, approved.id)).rejects.toMatchObject({
        code: "REVIEW_INVALID_TRANSITION",
      });
      expect(audit.rows).toEqual([]);
      expect(changed).toEqual([]);
    });
  });
});

describe("lista, filtrele și contoarele", () => {
  it("implicit «în așteptare», cele mai vechi primele; contoare pe stare și pe stele (aprobate)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = world(tx);
      const product = await createProduct(tx);
      const mk = async (rating: number, age: number) => {
        const review = await pendingReview(tx, { rating, productId: product.id });
        await tx.review.update({ where: { id: review.id }, data: { createdAt: daysAgo(age) } });
        return review.id;
      };
      const oldest = await mk(2, 5);
      await mk(4, 3);
      const toApprove = await mk(1, 2);
      await service.approve(owner, toApprove);
      const rejected = await mk(5, 1);
      await service.reject(owner, rejected, "spam");
      const list = await service.list(owner, { productQuery: product.id.slice(0, 0) || undefined });
      // în baza de test pot exista și alte recenzii: restrângem la produsul acesta prin căutare după nume exact
      const scoped = await service.list(owner, {
        productQuery: (await tx.product.findUniqueOrThrow({ where: { id: product.id } })).slug,
      });
      expect(list.total).toBeGreaterThanOrEqual(2);
      expect(scoped.filters.status).toBe("pending");
      expect(scoped.items.map((item) => item.id)[0]).toBe(oldest);
      expect(scoped.total).toBe(2);
      expect(scoped.statusCounts).toEqual({ pending: 2, approved: 1, rejected: 1 });
      expect(scoped.approvedByStars).toEqual({ 1: 1, 2: 0, 3: 0, 4: 0, 5: 0 });
      expect(await service.pendingCount(owner)).toBeGreaterThanOrEqual(2);
    });
  });

  it("filtre: stare, stele, produs, «conține link»; pagini", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = world(tx);
      const product = await createProduct(tx);
      const slug = (await tx.product.findUniqueOrThrow({ where: { id: product.id } })).slug;
      const plain = await pendingReview(tx, { rating: 3, productId: product.id });
      const linked = await pendingReview(tx, {
        rating: 5,
        productId: product.id,
        body: "Mai ieftin pe https://magazin-concurent.ro, merită vizitat.",
      });
      const approved = await pendingReview(tx, { rating: 5, productId: product.id });
      await service.approve(owner, approved.id);
      const q = { productQuery: slug };
      expect(
        (await service.list(owner, { ...q, status: "pending" })).items.map((i) => i.id).sort(),
      ).toEqual([plain.id, linked.id].sort());
      expect(
        (await service.list(owner, { ...q, status: "approved" })).items.map((i) => i.id),
      ).toEqual([approved.id]);
      expect((await service.list(owner, { ...q, stars: 5 })).items.map((i) => i.id)).toEqual([
        linked.id,
      ]);
      const withLink = await service.list(owner, { ...q, hasLink: true });
      expect(withLink.items.map((i) => i.id)).toEqual([linked.id]);
      expect(withLink.items[0]?.hasLink).toBe(true);
      expect(
        (await service.list(owner, { ...q, status: "pending" })).items.find(
          (i) => i.id === plain.id,
        )?.hasLink,
      ).toBe(false);
      // starea necunoscută cade pe implicit; pagina peste capăt se strânge
      expect(
        (await service.list(owner, { ...q, status: "published" as never })).filters.status,
      ).toBe("pending");
      expect((await service.list(owner, { ...q, page: 99 })).page).toBe(1);
      // căutarea e text, nu model LIKE: «%» și «_» nu potrivesc tot, dar se găsesc când chiar apar în nume
      expect((await service.list(owner, { productQuery: "%" })).total).toBe(0);
      expect((await service.list(owner, { productQuery: "_" })).total).toBe(0);
      const odd = await tx.product.create({
        data: { slug: `reducere-${slug}`, title: "Pompă 100% eficientă_v2", status: "active" },
        select: { id: true },
      });
      const oddCustomer = await createCustomer(tx);
      await tx.review.create({
        data: {
          productId: odd.id,
          customerId: oddCustomer.id,
          rating: 5,
          body: "Recenzie pentru produsul cu nume ciudat.",
          displayName: "A. B.",
        },
      });
      expect((await service.list(owner, { productQuery: "100% eficientă_v2" })).total).toBe(1);
    });
  });

  it("criteriul «conține link» din SQL și din JavaScript dau același rezultat", async () => {
    const samples = [
      "Merge bine.",
      "vezi https://exemplu.ro",
      "HTTP://X.Y",
      "www.exemplu",
      "magazin.ro e mai ieftin",
      "Am plătit 1.500 lei",
      "pompa de 2.5 kW",
      "scrie la nume.prenume@exemplu.com",
      "ok.biz",
      "text.xyz",
      "Preț 12.99 și 3.14",
    ];
    for (const sample of samples) {
      const [row] = await db.$queryRaw<
        { matches: boolean }[]
      >`SELECT ${sample} ~* ${LINK_SQL_PATTERN} AS matches`;
      expect(row?.matches, sample).toBe(containsLink(sample));
    }
  });
});

describe("detaliul: fără date personale în plus", () => {
  it("clientul și comanda apar doar cu `customers.read` și `orders.read`; emailul nu apare niciodată", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = world(tx);
      const customer = await createCustomer(tx);
      const product = await createProduct(tx);
      const order = await createOrder(tx, {
        customerId: customer.id,
        email: customer.email,
        products: [{ variantId: product.variantId }],
        deliveredAt: daysAgo(3),
      });
      const review = await tx.review.create({
        select: { id: true },
        data: {
          productId: product.id,
          customerId: customer.id,
          orderId: order.id,
          isVerified: true,
          rating: 4,
          body: "Recenzie verificată, suficient de lungă.",
          displayName: "Maria P.",
        },
      });
      const full = await service.get(owner, review.id);
      expect(full).toMatchObject({
        customerId: customer.id,
        customerName: customer.name,
        isVerified: true,
      });
      expect(full.order?.id).toBe(order.id);
      // Suportul are customers.read și nu are orders.read
      const supportNoOrders = roleSubject("support", [
        "admin.access",
        "reviews.read",
        "customers.read",
      ]);
      const noOrders = await service.get(supportNoOrders, review.id);
      expect(noOrders.customerId).toBe(customer.id);
      expect(noOrders.order).toBeNull();
      const onlyReviews = await service.get(reader, review.id);
      expect(onlyReviews.customerId).toBeNull();
      expect(onlyReviews.order).toBeNull();
      for (const detail of [full, noOrders, onlyReviews]) {
        expect(JSON.stringify(detail)).not.toContain(customer.email);
      }
      await expect(service.get(owner, "nu-exista")).rejects.toMatchObject({
        code: "REVIEW_NOT_FOUND",
      });
    });
  });

  it("istoricul deciziilor vine din jurnal: acțiunea, cine, când, motivul — fără text", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { service } = world(tx);
      const review = await pendingReview(tx);
      await service.reject(owner, review.id, "off_topic");
      await service.approve(owner, review.id);
      const detail = await service.get(owner, review.id);
      expect(detail.history.map((entry) => entry.action)).toEqual([
        "review.approve",
        "review.reject",
      ]);
      expect(detail.history[1]).toMatchObject({ reason: "off_topic", actorLabel: owner.email });
      expect(detail.history[0]?.reason).toBeNull();
    });
  });
});
