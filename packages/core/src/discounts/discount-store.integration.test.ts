import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { vatFromGross } from "@ecom/shared";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import {
  consumeDiscount,
  discountUsageCounts,
  hasPriorOrder,
  releaseDiscountUsage,
  type DiscountCustomer,
} from "./discount-store";

/**
 * Consumul și eliberarea unui cupon (Faza 17a), pe Postgres real. Testele de concurență rulează pe date COMISE, în tranzacții
 * paralele care ajung toate în același punct (barieră) înainte să consume; datele proprii se șterg la final. Fără date de seed.
 */
const db = getDb();
const created = { orders: [] as string[], discounts: [] as string[], channels: [] as string[] };

afterAll(async () => {
  await db.order.deleteMany({ where: { id: { in: created.orders } } });
  await db.discount.deleteMany({ where: { id: { in: created.discounts } } });
  await db.salesChannel.deleteMany({ where: { id: { in: created.channels } } });
  await db.$disconnect();
});

const uid = (): string => randomUUID().replaceAll("-", "").slice(0, 12);
const RATE = 2100;
const vat = (gross: number): number => vatFromGross(gross, RATE);
const email = (): string => `cupon-${uid()}@exemplu.test`;
const guest = (address = email()): DiscountCustomer => ({ userId: null, email: address });

/** O comandă cu o linie de 100,00 lei din care cuponul ia 10,00 lei. */
async function writeOrder(
  tx: TestTx,
  customer: DiscountCustomer,
  over: { coupon?: number; status?: string; paymentStatus?: string; customerId?: string } = {},
) {
  const channel = await tx.salesChannel.create({ data: { code: `t_${uid()}`, name: "Canal" } });
  const coupon = over.coupon ?? 1_000;
  const order = await tx.order.create({
    select: { id: true },
    data: {
      number: `T-${uid()}`,
      channelId: channel.id,
      email: customer.email ?? email(),
      customerId: over.customerId ?? null,
      phone: "0722000000",
      status: over.status ?? "pending",
      paymentStatus: over.paymentStatus ?? "pending",
      ...(over.status === "cancelled" ? { cancelledAt: new Date() } : {}),
      subtotalMinor: 10_000,
      discountMinor: coupon,
      shippingMinor: 0,
      taxMinor: vat(10_000) - vat(coupon),
      totalMinor: 10_000 - coupon,
      taxRateBps: RATE,
      shippingMethodCode: "courier",
      shippingSnapshot: {},
      paymentMethod: "cod",
      termsAcceptedAt: new Date(),
      termsConsentText: "Sunt de acord",
      termsConsentVersion: "t",
      idempotencyKey: randomUUID(),
      lines: {
        create: {
          sku: `K-${uid()}`,
          title: "Produs",
          quantity: 10_000n,
          unitSymbol: "buc",
          unitDecimals: 0,
          unitPriceMinor: 10_000,
          lineTotalMinor: 10_000,
          netMinor: 10_000 - vat(10_000),
          taxMinor: vat(10_000),
          taxRateBps: RATE,
          stockState: "in_stock",
          shippingClass: "standard",
          productSnapshot: {},
          couponDiscountMinor: coupon,
          couponDiscountTaxMinor: vat(coupon),
        },
      },
    },
  });
  return { orderId: order.id, channelId: channel.id };
}

const createDiscount = async (
  over: Record<string, unknown> = {},
  client: TestTx | typeof db = db,
) => {
  const row = await client.discount.create({
    data: {
      code: `T${uid().toUpperCase()}`,
      name: "Probă",
      type: "percent",
      percentBps: 1_000,
      ...over,
    },
  });
  if (client === db) created.discounts.push(row.id);
  return row;
};

const consume = (tx: TestTx, discountId: string, orderId: string, customer: DiscountCustomer) =>
  consumeDiscount(tx, {
    discountId,
    orderId,
    customer,
    discountMinor: 1_000,
    shippingDiscountMinor: 0,
    now: new Date(),
  });

class Refused extends Error {}

/** Plasează o comandă cu cuponul, ca în checkout: totul într-o tranzacție, anulată dacă consumul e refuzat. */
async function place(
  discountId: string,
  customer: DiscountCustomer,
  gate: () => Promise<void> = async () => {},
): Promise<string | null> {
  try {
    const saved = await db.$transaction(
      async (tx) => {
        const order = await writeOrder(tx, customer);
        await gate();
        if (!(await consume(tx, discountId, order.orderId, customer))) throw new Refused();
        return order;
      },
      { timeout: 30_000, maxWait: 30_000 },
    );
    created.orders.push(saved.orderId);
    created.channels.push(saved.channelId);
    return saved.orderId;
  } catch (error) {
    if (error instanceof Refused) return null;
    throw error;
  }
}

/** Toți așteptăm până când au ajuns `count` participanți. */
function barrier(count: number): () => Promise<void> {
  let arrived = 0;
  let open: () => void;
  const opened = new Promise<void>((resolve) => (open = resolve));
  return async () => {
    arrived += 1;
    if (arrived === count) open();
    await opened;
  };
}

const active = (discountId: string) =>
  db.discountUsage.count({ where: { discountId, status: "active" } });

describe("consumul sub cereri simultane", () => {
  it("limita totală 1: dintr-un grup de comenzi simultane, exact una primește codul", async () => {
    const discount = await createDiscount({ usageLimit: 1 });
    const gate = barrier(5);
    const results = await Promise.all(
      Array.from({ length: 5 }, () => place(discount.id, guest(), gate)),
    );
    expect(results.filter((id) => id !== null)).toHaveLength(1);
    expect(await active(discount.id)).toBe(1);
  });

  it("limita totală 3: exact trei din șase", async () => {
    const discount = await createDiscount({ usageLimit: 3 });
    const gate = barrier(6);
    const results = await Promise.all(
      Array.from({ length: 6 }, () => place(discount.id, guest(), gate)),
    );
    expect(results.filter((id) => id !== null)).toHaveLength(3);
  });

  it("limita pe client 1: același email, comenzi simultane, una singură", async () => {
    const discount = await createDiscount({ usageLimitPerCustomer: 1 });
    const customer = guest();
    const gate = barrier(4);
    const results = await Promise.all(
      Array.from({ length: 4 }, () => place(discount.id, customer, gate)),
    );
    expect(results.filter((id) => id !== null)).toHaveLength(1);
    // alt client o poate folosi în continuare
    expect(await place(discount.id, guest())).not.toBeNull();
  });

  it("limita pe client ține și când același om trece de la oaspete la cont, cu orice majuscule", async () => {
    const discount = await createDiscount({ usageLimitPerCustomer: 1 });
    const address = email();
    expect(await place(discount.id, guest(address.toUpperCase()))).not.toBeNull();
    expect(await place(discount.id, { userId: `u_${uid()}`, email: address })).toBeNull();
  });
});

describe("eliberarea", () => {
  it("o singură dată, și face loc altei comenzi", async () => {
    const discount = await createDiscount({ usageLimit: 1 });
    const orderId = (await place(discount.id, guest()))!;
    expect(await place(discount.id, guest())).toBeNull();
    const now = new Date();
    expect(await releaseDiscountUsage(db, orderId, now)).toBe(true);
    expect(await releaseDiscountUsage(db, orderId, new Date())).toBe(false);
    const row = await db.discountUsage.findUniqueOrThrow({ where: { orderId } });
    expect(row).toMatchObject({ status: "released", releasedAt: now });
    expect(await place(discount.id, guest())).not.toBeNull();
  });

  it("două eliberări simultane: doar una eliberează", async () => {
    const discount = await createDiscount();
    const orderId = (await place(discount.id, guest()))!;
    const results = await Promise.all([
      db.$transaction((tx) => releaseDiscountUsage(tx, orderId, new Date())),
      db.$transaction((tx) => releaseDiscountUsage(tx, orderId, new Date())),
    ]);
    expect(results.sort()).toEqual([false, true]);
  });

  it("o comandă fără cupon nu are ce elibera", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { orderId } = await writeOrder(tx, guest(), { coupon: 0 });
      expect(await releaseDiscountUsage(tx, orderId, new Date())).toBe(false);
    });
  });

  it("eliberare în același timp cu o a doua plasare: niciodată peste limită", async () => {
    for (let round = 0; round < 5; round += 1) {
      const discount = await createDiscount({ usageLimit: 1 });
      const first = (await place(discount.id, guest()))!;
      const [, second] = await Promise.all([
        db.$transaction((tx) => releaseDiscountUsage(tx, first, new Date())),
        place(discount.id, guest()),
      ]);
      expect(await active(discount.id)).toBe(second === null ? 0 : 1);
    }
  });
});

describe("dezactivarea din administrare în timpul plasării", () => {
  it("dacă dezactivarea ajunge prima, plasarea o așteaptă și e refuzată", async () => {
    const discount = await createDiscount();
    let blocked: Promise<string | null>;
    await db.$transaction(async (tx) => {
      await tx.discount.update({ where: { id: discount.id }, data: { isActive: false } });
      blocked = place(discount.id, guest());
      await new Promise((resolve) => setTimeout(resolve, 200));
    });
    expect(await blocked!).toBeNull();
    expect(await active(discount.id)).toBe(0);
  });

  it("dacă plasarea ajunge prima, utilizarea rămâne", async () => {
    const discount = await createDiscount();
    expect(await place(discount.id, guest())).not.toBeNull();
    await db.discount.update({ where: { id: discount.id }, data: { isActive: false } });
    expect(await active(discount.id)).toBe(1);
  });
});

describe("consumul refuză un cod care nu mai e valabil", () => {
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

  it.each([
    ["oprit", { isActive: false }],
    ["neînceput", { startsAt: inDays(1) }],
    ["expirat", { endsAt: inDays(-1) }],
  ])("%s", async (_label, over) => {
    const discount = await createDiscount(over);
    expect(await place(discount.id, guest())).toBeNull();
  });

  it("exact la sfârșitul valabilității nu mai trece; cu o milisecundă înainte, trece", async () => {
    const endsAt = inDays(1);
    const at = async (now: Date) => {
      const discount = await createDiscount({ endsAt });
      return inRolledBackTransaction(db, async (tx) => {
        const customer = guest();
        const { orderId } = await writeOrder(tx, customer);
        return consumeDiscount(tx, {
          discountId: discount.id,
          orderId,
          customer,
          discountMinor: 1_000,
          shippingDiscountMinor: 0,
          now,
        });
      });
    };
    expect(await at(endsAt)).toBe(false);
    expect(await at(new Date(endsAt.getTime() - 1))).toBe(true);
  });

  it("doar prima comandă: o altă comandă a clientului oprește consumul; comanda curentă nu se numără", async () => {
    const discount = await createDiscount({ firstOrderOnly: true });
    await inRolledBackTransaction(db, async (tx) => {
      const customer = guest();
      const take = (orderId: string) =>
        consumeDiscount(tx, {
          discountId: discount.id,
          orderId,
          customer,
          discountMinor: 1_000,
          shippingDiscountMinor: 0,
          now: new Date(),
        });
      const cancelled = await writeOrder(tx, customer, { coupon: 0, status: "cancelled" });
      expect(cancelled.orderId).toBeTruthy();
      const first = await writeOrder(tx, customer);
      expect(await take(first.orderId)).toBe(true);
      const second = await writeOrder(tx, customer);
      expect(await take(second.orderId)).toBe(false);
    });
  });

  it("scrie instantaneul regulii și cheia clientului", async () => {
    const discount = await createDiscount({ type: "fixed", percentBps: null, amountMinor: 1_000 });
    const address = email();
    const orderId = (await place(discount.id, guest(` ${address.toUpperCase()} `)))!;
    expect(await db.discountUsage.findUniqueOrThrow({ where: { orderId } })).toMatchObject({
      discountId: discount.id,
      customerKey: address,
      code: discount.code,
      type: "fixed",
      percentBps: null,
      amountMinor: 1_000,
      discountMinor: 1_000,
      shippingDiscountMinor: 0,
      status: "active",
      releasedAt: null,
    });
  });
});

describe("numărătorile", () => {
  it("utilizările active, în total și ale clientului", async () => {
    const discount = await createDiscount();
    const customer = guest();
    await place(discount.id, customer);
    await place(discount.id, guest());
    const released = (await place(discount.id, customer))!;
    await releaseDiscountUsage(db, released, new Date());
    expect(await discountUsageCounts(db, discount.id, customer)).toEqual({
      activeUsages: 2,
      customerUsages: 1,
    });
    expect(await discountUsageCounts(db, discount.id, { userId: null, email: null })).toEqual({
      activeUsages: 2,
      customerUsages: 0,
    });
  });

  it.each([
    ["o comandă în curs", {}, true],
    ["o comandă plătită", { status: "confirmed", paymentStatus: "paid" }, true],
    ["una anulată", { status: "cancelled", paymentStatus: "cancelled" }, false],
    ["una cu plata eșuată", { paymentStatus: "failed" }, false],
  ] as const)("prima comandă: %s", async (_label, over, prior) => {
    await inRolledBackTransaction(db, async (tx) => {
      const customer = guest();
      await writeOrder(tx, customer, { coupon: 0, ...over });
      const shouted = { userId: null, email: customer.email!.toUpperCase() };
      expect(await hasPriorOrder(tx, shouted)).toBe(prior);
    });
  });

  it("prima comandă se caută și după cont; fără cont și fără email nu se știe", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const userId = `u_${uid()}`;
      await writeOrder(tx, guest(), { coupon: 0, customerId: userId });
      expect(await hasPriorOrder(tx, { userId, email: email() })).toBe(true);
      expect(await hasPriorOrder(tx, guest())).toBe(false);
      expect(await hasPriorOrder(tx, { userId: null, email: null })).toBeNull();
    });
  });
});
