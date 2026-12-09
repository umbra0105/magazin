import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import {
  createApprovedReview,
  createCustomer,
  createOrder,
  createProduct,
  daysAgo,
  reviewSettings,
  uid,
} from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import {
  REVIEW_REQUEST_TEMPLATE,
  prepareReviewRequestEmail,
  reconcileReviewRequests,
  sendReviewRequests,
} from "./review-requests";
import { applyUnsubscribe, verifyUnsubscribeToken } from "./review-unsubscribe";
import { isReviewRequestOptedOut } from "./review-privacy";

/**
 * Faza 17b, cererea automată de recenzie pe Postgres real: fereastra de zile, cine primește și cine nu, idempotența, emailul prin
 * outbox (niciodată sincron), reverificarea la trimitere și dezabonarea. Ceas injectat (`now`), fără date fixe față de «acum»,
 * totul în tranzacție anulată. Asertările privesc comenzile TESTULUI (alte comenzi din bază nu contează).
 */
const db = getDb();
afterAll(async () => {
  await db.$disconnect();
});

const NOW = new Date();
/** APP_KEY de test: 32 de octeți codați base64, ca în aplicație. */
const KEY = Buffer.alloc(32, 1).toString("base64");
const OTHER_KEY = Buffer.alloc(32, 2).toString("base64");
const APP_URL = "https://magazin.exemplu";
const settings = (over = {}) => ({ ...reviewSettings(over), featureOn: true });

async function sale(
  tx: TestTx,
  over: {
    deliveredDaysAgo?: number | null;
    guest?: boolean;
    emailVerified?: boolean;
    status?: string;
    products?: number;
  } = {},
) {
  const customer = await createCustomer(tx, { emailVerified: over.emailVerified ?? true });
  const products = [];
  for (let i = 0; i < (over.products ?? 1); i += 1) products.push(await createProduct(tx));
  const delivered =
    over.deliveredDaysAgo === null ? undefined : daysAgo(over.deliveredDaysAgo ?? 6, NOW.getTime());
  const order = await createOrder(tx, {
    customerId: over.guest ? "" : customer.id,
    email: customer.email,
    products: products.map((p) => ({ variantId: p.variantId })),
    ...(delivered && { deliveredAt: delivered }),
    ...(over.status && {
      status: over.status,
      fulfillmentStatus: over.status === "cancelled" ? "cancelled" : "returned",
    }),
  });
  if (over.guest) await tx.order.update({ where: { id: order.id }, data: { customerId: null } });
  return { customer, products, order };
}

const run = (
  tx: TestTx,
  over: Parameters<typeof sendReviewRequests>[1]["settings"] = settings(),
  flagEnabled = true,
) => sendReviewRequests(tx, { now: NOW, settings: over, flagEnabled });

const requestOf = (tx: TestTx, orderId: string) =>
  tx.reviewRequest.findUnique({ where: { orderId } });
const dispatchesOf = (tx: TestTx, orderId: string) =>
  tx.emailDispatch.findMany({
    where: { template: REVIEW_REQUEST_TEMPLATE, eventKey: `review-request:${orderId}` },
  });

describe("fereastra de zile (ceas injectat)", () => {
  it.each([
    [4, false], // prea devreme: livrată acum 4 zile, întârziere 5
    [5, true], // exact la întârziere
    [8, true],
    [10, true], // exact la limita superioară
    [11, false], // prea veche: peste `requestMaxAgeDays`
    [60, false], // comenzile vechi nu inundă clienții
  ])(
    "livrată acum %i zile (întârziere 5, vechime maximă 10): trimisă = %s",
    async (days, expected) => {
      await inRolledBackTransaction(db, async (tx) => {
        const { order } = await sale(tx, { deliveredDaysAgo: days });
        await run(tx);
        expect((await requestOf(tx, order.id)) !== null).toBe(expected);
        expect((await dispatchesOf(tx, order.id)).length).toBe(expected ? 1 : 0);
      });
    },
  );

  it("întârzierea și vechimea maximă vin din setări; întârziere 0 = chiar în ziua livrării", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { order } = await sale(tx, { deliveredDaysAgo: 0 });
      await run(tx, settings({ requestDelayDays: 5, requestMaxAgeDays: 10 }));
      expect(await requestOf(tx, order.id)).toBeNull();
      await run(tx, settings({ requestDelayDays: 0, requestMaxAgeDays: 10 }));
      expect(await requestOf(tx, order.id)).not.toBeNull();
    });
  });

  it("fereastră inversată (vechime maximă mai mică decât întârzierea): nu se trimite nimic", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { order } = await sale(tx, { deliveredDaysAgo: 6 });
      await run(tx, settings({ requestDelayDays: 9, requestMaxAgeDays: 3 }));
      expect(await requestOf(tx, order.id)).toBeNull();
    });
  });

  it("comandă nelivrată: nu primește cerere", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { order } = await sale(tx, { deliveredDaysAgo: null });
      await run(tx);
      expect(await requestOf(tx, order.id)).toBeNull();
    });
  });
});

describe("cine primește cererea", () => {
  it("clientul cu cont și email verificat: UN email în outbox, către adresa lui, fără date în plus", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, order } = await sale(tx);
      await run(tx);
      const request = await requestOf(tx, order.id);
      expect(request).toMatchObject({ status: "queued", customerId: customer.id, sentAt: null });
      const rows = await dispatchesOf(tx, order.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        template: REVIEW_REQUEST_TEMPLATE,
        recipient: customer.email.toLowerCase(),
        audience: "customer",
        status: "queued",
        data: { orderId: order.id },
      });
      // nimic sincron: nu s-a trimis nimic, doar rândul din outbox; fără jeton sau nume în datele din coadă
      expect(rows[0]?.sentAt).toBeNull();
      expect(JSON.stringify(rows[0]?.data)).not.toMatch(/token|dezabon|@/i);
    });
  });

  it.each([
    ["a bifat marketingul", true],
    ["nu l-a bifat", false],
    ["nu are preferințe salvate", null],
  ])(
    "bifa de marketing nu contează (clientul existent, cu dezabonare în fiecare mesaj): clientul care %s primește cererea",
    async (_name, optIn) => {
      await inRolledBackTransaction(db, async (tx) => {
        const { customer, order } = await sale(tx);
        if (optIn !== null)
          await tx.customerPreference.create({
            data: {
              userId: customer.id,
              marketingOptIn: optIn,
              marketingDecisionAt: new Date(),
              marketingDecisionText: "Vreau oferte și noutăți",
            },
          });
        await run(tx);
        expect(await dispatchesOf(tx, order.id)).toHaveLength(1);
      });
    },
  );

  it("oaspete fără cont (comandă fără client): nu primește", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { order } = await sale(tx, { guest: true });
      await run(tx);
      expect(await requestOf(tx, order.id)).toBeNull();
      expect(await dispatchesOf(tx, order.id)).toHaveLength(0);
    });
  });

  it("email neverificat: nu primește", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { order } = await sale(tx, { emailVerified: false });
      await run(tx);
      expect(await requestOf(tx, order.id)).toBeNull();
    });
  });

  it("cont anonimizat: nu primește", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, order } = await sale(tx);
      await tx.user.update({ where: { id: customer.id }, data: { anonymizedAt: new Date() } });
      await run(tx);
      expect(await requestOf(tx, order.id)).toBeNull();
    });
  });

  it("dezabonat: nu primește", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, order } = await sale(tx);
      await tx.reviewRequestOptOut.create({ data: { customerId: customer.id } });
      await run(tx);
      expect(await requestOf(tx, order.id)).toBeNull();
      expect(await dispatchesOf(tx, order.id)).toHaveLength(0);
    });
  });

  it.each([["cancelled"], ["returned"]])("comandă %s: nu primește", async (status) => {
    await inRolledBackTransaction(db, async (tx) => {
      const { order } = await sale(tx, { status });
      await run(tx);
      expect(await requestOf(tx, order.id)).toBeNull();
    });
  });

  it("toate produsele deja evaluate: nu se trimite nimic; se notează «omisă», o singură dată", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, products, order } = await sale(tx);
      await createApprovedReview(tx, {
        productId: products[0]!.id,
        customerId: customer.id,
        rating: 5,
      });
      await run(tx);
      await run(tx);
      expect(await requestOf(tx, order.id)).toMatchObject({
        status: "skipped",
        skipReason: "nothing_to_review",
      });
      expect(await dispatchesOf(tx, order.id)).toHaveLength(0);
    });
  });

  it("cu flag-ul `reviews` oprit sau `requestsEnabled` oprit: nu se face nimic", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { order } = await sale(tx);
      const off = await run(tx, settings(), false);
      expect(off).toEqual({ queued: 0, skipped: 0, failed: 0, more: false });
      const disabled = await run(tx, settings({ requestsEnabled: false }));
      expect(disabled.queued).toBe(0);
      expect(await requestOf(tx, order.id)).toBeNull();
      expect(await dispatchesOf(tx, order.id)).toHaveLength(0);
    });
  });
});

describe("o singură cerere pe comandă", () => {
  it("a doua rulare nu trimite nimic în plus: un rând de cerere și un rând în outbox", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { order } = await sale(tx);
      await run(tx);
      await run(tx);
      await run(tx);
      expect(await tx.reviewRequest.count({ where: { orderId: order.id } })).toBe(1);
      expect(await dispatchesOf(tx, order.id)).toHaveLength(1);
    });
  });

  it("o comandă cu mai multe produse primește UN singur email, nu unul pe produs", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { order } = await sale(tx, { products: 4 });
      await run(tx);
      expect(await dispatchesOf(tx, order.id)).toHaveLength(1);
    });
  });
});

describe("emailul se pregătește la trimitere (reverificare)", () => {
  const prepare = (tx: TestTx, orderId: string, recipient: string) =>
    prepareReviewRequestEmail(tx, { orderId, recipient, appKey: KEY, appUrl: APP_URL, now: NOW });

  async function enabled(tx: TestTx) {
    await tx.featureFlag.upsert({
      where: { key: "reviews" },
      create: { key: "reviews", enabled: true, description: "Recenzii" },
      update: { enabled: true },
    });
    await tx.setting.deleteMany({ where: { key: { startsWith: "reviews." } } });
  }

  it("variabile: client, număr, cel mult 3 produse, link către cont, dezabonare cu jeton valid", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await enabled(tx);
      const { customer, order } = await sale(tx, { products: 5 });
      await run(tx);
      const prepared = await prepare(tx, order.id, customer.email.toLowerCase());
      expect(prepared.kind).toBe("ready");
      if (prepared.kind !== "ready") return;
      expect(prepared.vars.produse.split(", ")).toHaveLength(3);
      expect(prepared.vars.numar).toMatch(/^T-/);
      expect(prepared.vars.link).toBe(`${APP_URL}/cont/recenzii`);
      expect(prepared.vars.client).toBe(customer.name);
      const token = prepared.vars.dezabonare.replace(`${APP_URL}/dezabonare-recenzii/`, "");
      const request = await requestOf(tx, order.id);
      expect(verifyUnsubscribeToken(KEY, token, NOW)).toEqual({ ok: true, requestId: request!.id });
      expect(prepared.vars.dezabonare).not.toContain(customer.email);
    });
  });

  it.each([
    [
      "clientul s-a dezabonat între timp",
      async (tx: TestTx, c: { id: string }) =>
        void (await tx.reviewRequestOptOut.create({ data: { customerId: c.id } })),
    ],
    [
      "contul a fost anonimizat",
      async (tx: TestTx, c: { id: string }) =>
        void (await tx.user.update({ where: { id: c.id }, data: { anonymizedAt: new Date() } })),
    ],
    [
      "emailul s-a schimbat",
      async (tx: TestTx, c: { id: string }) =>
        void (await tx.user.update({
          where: { id: c.id },
          data: { email: `nou-${uid()}@exemplu.test` },
        })),
    ],
    [
      "emailul nu mai e verificat",
      async (tx: TestTx, c: { id: string }) =>
        void (await tx.user.update({ where: { id: c.id }, data: { emailVerified: false } })),
    ],
  ])("omis la trimitere: %s", async (_name, change) => {
    await inRolledBackTransaction(db, async (tx) => {
      await enabled(tx);
      const { customer, order } = await sale(tx);
      await run(tx);
      await change(tx, customer);
      expect((await prepare(tx, order.id, customer.email.toLowerCase())).kind).toBe("skip");
    });
  });

  it("omis la trimitere: comanda anulată între timp, toate evaluate între timp, funcția oprită, trimiterea oprită", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await enabled(tx);
      const { customer, products, order } = await sale(tx);
      await run(tx);
      const recipient = customer.email.toLowerCase();
      expect((await prepare(tx, order.id, recipient)).kind).toBe("ready");
      await createApprovedReview(tx, {
        productId: products[0]!.id,
        customerId: customer.id,
        rating: 5,
      });
      expect(await prepare(tx, order.id, recipient)).toMatchObject({
        kind: "skip",
        reason: "toate produsele sunt deja evaluate",
      });
      await tx.review.deleteMany({ where: { customerId: customer.id } });
      await tx.order.update({
        where: { id: order.id },
        data: { status: "cancelled", cancelledAt: new Date() },
      });
      expect((await prepare(tx, order.id, recipient)).kind).toBe("skip");
      await tx.order.update({
        where: { id: order.id },
        data: { status: "completed", cancelledAt: null },
      });
      await tx.setting.create({
        data: { key: "reviews.requestsEnabled", group: "reviews", value: false },
      });
      expect((await prepare(tx, order.id, recipient)).kind).toBe("skip");
      await tx.setting.deleteMany({ where: { key: "reviews.requestsEnabled" } });
      await tx.featureFlag.update({ where: { key: "reviews" }, data: { enabled: false } });
      expect((await prepare(tx, order.id, recipient)).kind).toBe("skip");
    });
  });
});

describe("starea cererii după trimitere", () => {
  it("emailul trimis → `sent` cu momentul trimiterii; omis sau eșuat → `skipped`", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const a = await sale(tx);
      const b = await sale(tx);
      const c = await sale(tx);
      await run(tx);
      const sentAt = new Date(NOW.getTime() - 60_000);
      await tx.emailDispatch.updateMany({
        where: { eventKey: `review-request:${a.order.id}` },
        data: { status: "sent", sentAt },
      });
      await tx.emailDispatch.updateMany({
        where: { eventKey: `review-request:${b.order.id}` },
        data: { status: "skipped" },
      });
      await tx.emailDispatch.updateMany({
        where: { eventKey: `review-request:${c.order.id}` },
        data: { status: "failed" },
      });
      await reconcileReviewRequests(tx, NOW);
      expect(await requestOf(tx, a.order.id)).toMatchObject({ status: "sent", sentAt });
      expect(await requestOf(tx, b.order.id)).toMatchObject({
        status: "skipped",
        skipReason: "email_skipped",
      });
      expect(await requestOf(tx, c.order.id)).toMatchObject({
        status: "skipped",
        skipReason: "email_failed",
      });
    });
  });
});

describe("dezabonarea", () => {
  it("jeton valid: clientul e dezabonat; refolosit, nu schimbă nimic; apoi nu mai primește cereri", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, order } = await sale(tx);
      await run(tx);
      const request = await requestOf(tx, order.id);
      const { issueUnsubscribeToken } = await import("./review-unsubscribe");
      const token = issueUnsubscribeToken(KEY, request!.id, new Date(NOW.getTime() + 86_400_000));
      expect(await applyUnsubscribe(tx, KEY, token, NOW)).toBe("done");
      expect(await applyUnsubscribe(tx, KEY, token, NOW)).toBe("done");
      expect(await isReviewRequestOptedOut(tx, customer.id)).toBe(true);
      expect(await tx.reviewRequestOptOut.count({ where: { customerId: customer.id } })).toBe(1);
      const next = await sale(tx);
      await tx.order.update({ where: { id: next.order.id }, data: { customerId: customer.id } });
      await run(tx);
      expect(await requestOf(tx, next.order.id)).toBeNull();
    });
  });

  it("dezabonarea funcționează ÎNTOTDEAUNA, și cu funcția `reviews` oprită (decizia 2026-12-09)", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, order } = await sale(tx);
      await run(tx);
      await tx.featureFlag.upsert({
        where: { key: "reviews" },
        create: { key: "reviews", enabled: false, description: "Recenzii" },
        update: { enabled: false },
      });
      const request = await requestOf(tx, order.id);
      const { issueUnsubscribeToken } = await import("./review-unsubscribe");
      const token = issueUnsubscribeToken(KEY, request!.id, new Date(NOW.getTime() + 86_400_000));
      expect(await applyUnsubscribe(tx, KEY, token, NOW)).toBe("done");
      expect(await isReviewRequestOptedOut(tx, customer.id)).toBe(true);
    });
  });

  it("jeton alterat sau expirat: nimic se schimbă; același răspuns pentru o cerere inexistentă", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { customer, order } = await sale(tx);
      await run(tx);
      const request = await requestOf(tx, order.id);
      const { issueUnsubscribeToken } = await import("./review-unsubscribe");
      const good = issueUnsubscribeToken(KEY, request!.id, new Date(NOW.getTime() + 86_400_000));
      const expired = issueUnsubscribeToken(KEY, request!.id, new Date(NOW.getTime() - 1_000));
      const ghost = issueUnsubscribeToken(
        KEY,
        "cmnuexista0123456789abcd",
        new Date(NOW.getTime() + 86_400_000),
      );
      expect(await applyUnsubscribe(tx, KEY, `${good}x`, NOW)).toBe("invalid");
      expect(await applyUnsubscribe(tx, KEY, expired, NOW)).toBe("expired");
      expect(await applyUnsubscribe(tx, KEY, ghost, NOW)).toBe("invalid");
      expect(await applyUnsubscribe(tx, OTHER_KEY, good, NOW)).toBe("invalid");
      expect(await isReviewRequestOptedOut(tx, customer.id)).toBe(false);
    });
  });
});
