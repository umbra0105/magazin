import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import { runBaseSeed } from "../seed/base-seed";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { addStockProduct, createStockContext } from "../test-utils/stock-fixtures";
import { CartService, type CartOwner, type CartRuntimeSettings } from "./cart-service";

/**
 * Cuponul în coș (Faza 17a), pe Postgres real, în tranzacție anulată. Fără date de seed în afară de depozitul creat aici.
 * Ceasul e injectat (`NOW`); valabilitățile pleacă din el.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const storage = new LocalStorageDriver({
  rootDir: "unused-in-test",
  appUrl: "https://magazin.test",
  signingKey: deriveSigningKey(Buffer.alloc(32, 7).toString("base64")),
});
const NOW = new Date("2030-06-15T12:00:00.000Z");
const DAY = 86_400_000;
const SETTINGS: CartRuntimeSettings = {
  showSalePricing: false,
  taxStandardRate: 21,
  lowStockSteps: 2,
  defaultLeadTimeDays: 14,
  guestCartDays: 30,
  userCartDays: 90,
  maxLines: 50,
  maxStepsPerLine: 1000,
  freeShippingThreshold: null,
};

interface Harness {
  tx: TestTx;
  service: CartService;
  product: (price: number) => Promise<{ variantId: string; productId: string }>;
  /** Un coș de oaspete cu o bucată din fiecare variantă. */
  cartWith: (...variantIds: string[]) => Promise<CartOwner>;
  discount: (over?: Record<string, unknown>) => Promise<{ id: string; code: string }>;
}

const run = (fn: (h: Harness) => Promise<void>) =>
  inRolledBackTransaction(db, async (tx) => {
    await runBaseSeed(tx);
    const ctx = await createStockContext(tx, { useDefaultWarehouse: true });
    const service = new CartService({
      db: tx,
      storage,
      readSettings: async () => SETTINGS,
      now: () => NOW,
    });
    await fn({
      tx,
      service,
      product: async (price) => {
        const made = await addStockProduct(tx, ctx, {
          status: "active",
          variants: [{ physical: "100" }],
        });
        const variantId = made.variants[0]!.id;
        await tx.productVariant.update({ where: { id: variantId }, data: { price } });
        return { variantId, productId: made.productId };
      },
      cartWith: async (...variantIds) => {
        let owner: CartOwner = { kind: "guest", token: null };
        for (const variantId of variantIds) {
          const added = await service.add(owner, { variantId, quantity: "minimum" });
          if (added.newToken) owner = { kind: "guest", token: added.newToken };
        }
        return owner;
      },
      discount: async (over = {}) =>
        tx.discount.create({
          data: {
            code: `T${randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`,
            name: "Probă",
            type: "percent",
            percentBps: 1_000,
            ...over,
          },
        }),
    });
  });

const total = (view: { totals: { totalMinor: number; couponMinor: number } }) => [
  view.totals.totalMinor,
  view.totals.couponMinor,
];

describe("aplicarea codului", () => {
  it("scrie codul pe coș și recalculează totalul prin motor", async () => {
    await run(async (h) => {
      const owner = await h.cartWith((await h.product(10_000)).variantId);
      const before = await h.service.view(owner);
      expect(before.coupon).toBeUndefined();
      const discount = await h.discount();
      const result = await h.service.applyDiscount(owner, ` ${discount.code.toLowerCase()} `);
      expect(result.refusal).toBeNull();
      expect(total(result.view)).toEqual([9_000, 1_000]);
      expect(result.view.coupon).toEqual({
        code: discount.code,
        type: "percent",
        refusal: null,
        discountMinor: 1_000,
        minSubtotalMinor: null,
        // TVA-ul de pe comandă: TVA-ul liniei de 100,00 lei (17,36) minus cel al reducerii de 10,00 lei (1,74)
        vatMinor: 1_562,
      });
      // rămâne pe coș
      expect(total(await h.service.view(owner))).toEqual([9_000, 1_000]);
    });
  });

  it("un al doilea cod îl înlocuiește pe primul", async () => {
    await run(async (h) => {
      const owner = await h.cartWith((await h.product(10_000)).variantId);
      await h.service.applyDiscount(owner, (await h.discount()).code);
      const second = await h.discount({ type: "fixed", percentBps: null, amountMinor: 2_500 });
      const result = await h.service.applyDiscount(owner, second.code);
      expect(total(result.view)).toEqual([7_500, 2_500]);
      expect(await h.tx.cartDiscount.count({ where: { discountId: second.id } })).toBe(1);
    });
  });

  it("scoaterea codului readuce totalul", async () => {
    await run(async (h) => {
      const owner = await h.cartWith((await h.product(10_000)).variantId);
      await h.service.applyDiscount(owner, (await h.discount()).code);
      const view = await h.service.removeDiscount(owner);
      expect(view.coupon).toBeUndefined();
      expect(total(view)).toEqual([10_000, 0]);
    });
  });

  it("inexistent, oprit, neînceput, expirat, epuizat: același răspuns, nimic scris pe coș", async () => {
    await run(async (h) => {
      const owner = await h.cartWith((await h.product(10_000)).variantId);
      const used = await h.discount({ usageLimit: 1 });
      const channel = await h.tx.salesChannel.create({
        data: { code: `t_${randomUUID().slice(0, 8)}`, name: "Canal" },
      });
      const order = await h.tx.order.create({
        data: {
          number: `T-${randomUUID().slice(0, 12)}`,
          channelId: channel.id,
          email: "alt@exemplu.test",
          phone: "0722000000",
          subtotalMinor: 100,
          shippingMinor: 0,
          taxMinor: 17,
          totalMinor: 100,
          taxRateBps: 2100,
          shippingMethodCode: "courier",
          shippingSnapshot: {},
          paymentMethod: "cod",
          termsAcceptedAt: NOW,
          termsConsentText: "t",
          termsConsentVersion: "t",
          idempotencyKey: randomUUID(),
        },
      });
      await h.tx.discountUsage.create({
        data: {
          discountId: used.id,
          orderId: order.id,
          customerKey: "alt@exemplu.test",
          code: used.code,
          type: "percent",
          percentBps: 1_000,
          discountMinor: 10,
        },
      });
      const codes = [
        "NUEXISTA123",
        "!!",
        (await h.discount({ isActive: false })).code,
        (await h.discount({ startsAt: new Date(NOW.getTime() + DAY) })).code,
        (await h.discount({ endsAt: NOW })).code,
        used.code,
      ];
      for (const code of codes) {
        const result = await h.service.applyDiscount(owner, code);
        expect(result.refusal, code).toBe("unavailable");
        expect(result.minSubtotalMinor, code).toBeNull();
        expect(result.view.coupon, code).toBeUndefined();
      }
      expect(await h.tx.cartDiscount.count({ where: { cart: { items: { some: {} } } } })).toBe(0);
    });
  });

  it("pentru un cod disponibil spune motivul și nu îl scrie pe coș", async () => {
    await run(async (h) => {
      const owner = await h.cartWith((await h.product(10_000)).variantId);
      const minimum = await h.discount({ minSubtotalMinor: 20_000 });
      const result = await h.service.applyDiscount(owner, minimum.code);
      expect(result).toMatchObject({ refusal: "min_subtotal", minSubtotalMinor: 20_000 });
      expect(result.view.coupon).toBeUndefined();
      const group = await h.discount({ customerGroupIds: ["grup-inexistent"] });
      expect((await h.service.applyDiscount(owner, group.code)).refusal).toBe("group_not_allowed");
    });
  });

  it("pe un coș gol nu se aplică nimic", async () => {
    await run(async (h) => {
      const discount = await h.discount();
      const result = await h.service.applyDiscount({ kind: "guest", token: null }, discount.code);
      expect(result.refusal).toBe("unavailable");
    });
  });
});

describe("codul deja aplicat se judecă din nou la fiecare afișare", () => {
  it("coșul scade sub minim: rămâne scris, dar nu reduce nimic și spune de ce", async () => {
    await run(async (h) => {
      const a = await h.product(15_000);
      const b = await h.product(10_000);
      const owner = await h.cartWith(a.variantId, b.variantId);
      const discount = await h.discount({ minSubtotalMinor: 20_000 });
      expect((await h.service.applyDiscount(owner, discount.code)).refusal).toBeNull();
      const { view } = await h.service.remove(owner, a.variantId);
      expect(total(view)).toEqual([10_000, 0]);
      expect(view.coupon).toMatchObject({
        refusal: "min_subtotal",
        discountMinor: 0,
        minSubtotalMinor: 20_000,
      });
    });
  });

  it("dezactivat între timp: răspunsul generic", async () => {
    await run(async (h) => {
      const owner = await h.cartWith((await h.product(10_000)).variantId);
      const discount = await h.discount();
      await h.service.applyDiscount(owner, discount.code);
      await h.tx.discount.update({ where: { id: discount.id }, data: { isActive: false } });
      const view = await h.service.view(owner);
      expect(total(view)).toEqual([10_000, 0]);
      expect(view.coupon).toMatchObject({ refusal: "unavailable", discountMinor: 0 });
    });
  });

  it("nu duce comanda sub minimul de plată; cu transport, minimul îl acoperă transportul", async () => {
    await run(async (h) => {
      const owner = await h.cartWith((await h.product(10_000)).variantId);
      const all = await h.discount({ type: "fixed", percentBps: null, amountMinor: 50_000 });
      await h.service.applyDiscount(owner, all.code);
      // minimul implicit e 1 leu (setarea `loyalty.minCashAmount`)
      expect(total(await h.service.view(owner))).toEqual([100, 9_900]);
      expect(total(await h.service.view(owner, { shippingMinor: 2_000 }))).toEqual([0, 10_000]);
    });
  });

  it("punctele se aplică după cupon", async () => {
    await run(async (h) => {
      const owner = await h.cartWith((await h.product(10_000)).variantId);
      await h.service.applyDiscount(owner, (await h.discount()).code);
      const view = await h.service.view(owner, { pointsDiscountMinor: 500 });
      expect(view.totals).toMatchObject({
        totalMinor: 9_000,
        couponMinor: 1_000,
        pointsDiscountMinor: 500,
      });
    });
  });

  it("doar prima comandă: pentru oaspete se verifică după emailul scris la comandă", async () => {
    await run(async (h) => {
      const owner = await h.cartWith((await h.product(10_000)).variantId);
      const first = await h.discount({ firstOrderOnly: true });
      expect((await h.service.applyDiscount(owner, first.code)).refusal).toBeNull();
      const channel = await h.tx.salesChannel.create({
        data: { code: `t_${randomUUID().slice(0, 8)}`, name: "Canal" },
      });
      await h.tx.order.create({
        data: {
          number: `T-${randomUUID().slice(0, 12)}`,
          channelId: channel.id,
          email: "fidel@exemplu.test",
          phone: "0722000000",
          subtotalMinor: 100,
          shippingMinor: 0,
          taxMinor: 17,
          totalMinor: 100,
          taxRateBps: 2100,
          shippingMethodCode: "courier",
          shippingSnapshot: {},
          paymentMethod: "cod",
          termsAcceptedAt: NOW,
          termsConsentText: "t",
          termsConsentVersion: "t",
          idempotencyKey: randomUUID(),
        },
      });
      const view = await h.service.view(owner, { email: "Fidel@exemplu.test" });
      expect(view.coupon?.refusal).toBe("first_order_only");
      expect(total(view)).toEqual([10_000, 0]);
    });
  });
});

describe("la conectare, codul coșului de oaspete se mută în coșul contului", () => {
  const user = async (tx: TestTx) => {
    const id = `u_${randomUUID().slice(0, 12)}`;
    await tx.user.create({ data: { id, email: `${id}@exemplu.test`, name: "Client" } });
    return id;
  };

  it("dacă acesta nu are deja unul", async () => {
    await run(async (h) => {
      const owner = await h.cartWith((await h.product(10_000)).variantId);
      const discount = await h.discount();
      await h.service.applyDiscount(owner, discount.code);
      const userId = await user(h.tx);
      await h.service.mergeGuestIntoUser((owner as { token: string }).token, userId);
      const view = await h.service.view({ kind: "user", userId });
      expect(view.coupon?.code).toBe(discount.code);
    });
  });
});
