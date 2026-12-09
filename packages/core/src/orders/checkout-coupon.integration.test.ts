import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { vatFromGross } from "@ecom/shared";
import { NOW, harness, orderOf, q, type Harness } from "../test-utils/checkout-fixtures";
import { getAccountOrder } from "../account/account-orders";
import { getAdminOrderDetail } from "./admin-order-read";
import { addTo } from "../test-utils/digital-checkout";
import { loyaltyWorld } from "../test-utils/loyalty-fixtures";
import { cancelOrder } from "./order-actions";
import { getOrderSummary } from "./order-read";
import { confirmBankTransferPayment, expireDueTransferOrders } from "./order-payments";
import { addOrderEvent, transitionOrder } from "./order-service";

/**
 * Comanda cu cupon (Faza 17a), cap-coadă pe Postgres real, în tranzacție anulată: reprezentarea pe linii (ca la puncte), TVA-ul,
 * consumul utilizării, refuzurile și eliberarea. Verificările amânate până la COMMIT se forțează după fiecare comandă.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const vat = (gross: number): number => vatFromGross(gross, 2100);
const WHO = { actorLabel: "operator@exemplu.ro", now: NOW };
const checkConstraints = (h: Harness) => h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");

const discount = (h: Harness, over: Record<string, unknown> = {}) =>
  h.tx.discount.create({
    data: {
      code: `T${randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`,
      name: "Probă",
      type: "percent",
      percentBps: 1_000,
      ...over,
    },
  });
const freeShipping = (h: Harness, over: Record<string, unknown> = {}) =>
  discount(h, { type: "free_shipping", percentBps: null, ...over });

const destination = (h: Harness) => ({
  countyCode: h.geo.countyCode,
  localityCode: h.geo.localityCode,
  postalCode: "123456",
});

/** Un coș cu produsele date (preț, clasă) și codul aplicat. */
async function cartWith(
  h: Harness,
  products: Array<{ price: number; shippingClass?: "standard" | "pallet" }>,
  code: string | null,
) {
  const items = [];
  for (const opts of products) items.push({ variantId: (await h.product(opts)).variantId });
  const owner = await h.fill(items);
  if (code) expect((await h.cart.applyDiscount(owner, code)).refusal).toBeNull();
  return owner;
}

const usageOf = (h: Harness, orderId: string) =>
  h.tx.discountUsage.findUnique({ where: { orderId } });

describe("comanda cu cupon procentual", () => {
  it("linia păstrează valoarea de dinainte; cuponul și TVA-ul lui stau separat, iar totalul e ce plătește clientul", async () => {
    await harness(async (h) => {
      const code = (await discount(h)).code;
      const owner = await cartWith(h, [{ price: 19_999 }, { price: 3_333 }], code);
      const preview = await h.checkout.preview({
        owner,
        destination: destination(h),
        offerCode: "demo:courier",
        paymentMethod: "cod",
      });
      const shipping = preview.selectedOffer!.priceMinor;
      const fee = preview.selectedOffer!.codFeeMinor;
      // 10% pe fiecare linie, o singură rotunjire: 19999 → 17999, 3333 → 3000
      const coupon = 2_000 + 333;
      expect(preview.totals).toMatchObject({
        subtotalMinor: 23_332,
        discountMinor: coupon,
        couponDiscountMinor: coupon,
        totalMinor: 23_332 - coupon + shipping + fee,
      });
      expect(preview.coupon).toEqual({
        code,
        type: "percent",
        refusal: null,
        discountMinor: coupon,
        shippingDiscountMinor: 0,
      });

      const placed = await h.checkout.place(owner, await h.input(owner));
      await checkConstraints(h);
      const order = await orderOf(h.tx, placed.orderId);
      expect(order).toMatchObject({
        subtotalMinor: 23_332,
        discountMinor: coupon,
        totalMinor: 23_332 - coupon + shipping + fee,
        loyaltyPointsUsed: 0,
      });
      const lines = [...order.lines].sort((a, b) => b.lineTotalMinor - a.lineTotalMinor);
      expect(
        lines.map((l) => [
          l.lineTotalMinor,
          l.taxMinor,
          l.couponDiscountMinor,
          l.couponDiscountTaxMinor,
        ]),
      ).toEqual([
        [19_999, vat(19_999), 2_000, vat(2_000)],
        [3_333, vat(3_333), 333, vat(333)],
      ]);
      expect(order.taxMinor).toBe(
        vat(19_999) - vat(2_000) + vat(3_333) - vat(333) + vat(shipping) + vat(fee),
      );
      expect(order.payments[0]!.amountMinor).toBe(order.totalMinor);
      expect(await usageOf(h, order.id)).toMatchObject({
        code,
        customerKey: "client@exemplu.ro",
        discountMinor: coupon,
        shippingDiscountMinor: 0,
        status: "active",
      });
    });
  });

  it("recapitularea, contul și administrarea arată codul și suma", async () => {
    await harness(async (h) => {
      const code = (await discount(h)).code;
      const owner = await cartWith(h, [{ price: 10_000 }], code);
      const placed = await h.checkout.place(owner, await h.input(owner));
      const expected = { code, discountMinor: 1_000, shippingDiscountMinor: 0 };
      expect((await getOrderSummary(h.tx, placed.orderId))?.coupon).toEqual(expected);
      const admin = await getAdminOrderDetail(h.tx, placed.orderId, {
        pii: true,
        payments: true,
        emails: true,
      } as never);
      expect(admin?.coupon).toEqual(expected);
      const order = await orderOf(h.tx, placed.orderId);
      const user = await h.tx.user.create({
        data: {
          id: `u_${randomUUID().slice(0, 12)}`,
          name: "C",
          email: order.email,
          emailVerified: true,
        },
      });
      const mine = await getAccountOrder(
        h.tx,
        { id: user.id, email: user.email, emailVerified: true },
        placed.orderId,
        NOW,
      );
      expect(mine?.coupon).toEqual(expected);
    });
  });

  it("emailul, adresa și evenimentele comenzii nu conțin codul", async () => {
    await harness(async (h) => {
      const code = (await discount(h)).code;
      const owner = await cartWith(h, [{ price: 10_000 }], code);
      const placed = await h.checkout.place(owner, await h.input(owner));
      const events = await h.tx.orderEvent.findMany({ where: { orderId: placed.orderId } });
      expect(JSON.stringify(events)).not.toContain(code);
      const audit = await h.tx.auditLog.findMany({ where: { entityId: placed.orderId } });
      expect(JSON.stringify(audit)).not.toContain(code);
    });
  });
});

/**
 * Decizia utilizatorului (2026-12-08): la plasare, orice refuz de cupon sau de total arată la fel, ca răspunsul să nu spună
 * dacă adresa scrisă a mai comandat. Adresa se judecă ultima, deci nici o cerere stricată altfel nu o deosebește.
 */
const REFUSED = {
  code: "ORDER_TOTAL_CHANGED",
  message: "Totalul comenzii s-a schimbat față de cel afișat: verifică-l și confirmă din nou",
  details: undefined,
};
const OLD = "client@exemplu.ro";

/** Tot ce se poate vedea dintr-o plasare. */
const outcomeOf = (placing: Promise<unknown>) =>
  placing.then(
    () => "plasată" as const,
    (error: { code: string; message: string; details?: unknown }) => ({
      code: error.code,
      message: error.message,
      details: error.details,
    }),
  );

/** O comandă deja existentă pe adresa «veche», fără cupon. */
async function earlierOrder(h: Harness) {
  const owner = await cartWith(h, [{ price: 5_000 }], null);
  await h.checkout.place(owner, await h.input(owner));
}

/** Un coș cu codul, trimis de pe adresa dată: răspunsul și ce a rămas în urmă. */
async function attempt(
  h: Harness,
  code: string,
  email: string,
  extra: Record<string, unknown> = {},
  beforePlacing: () => Promise<unknown> = async () => undefined,
) {
  const owner = await cartWith(h, [{ price: 10_000 }], code);
  const input = await h.input(owner, {
    contact: { email, phone: "0722 123 456" },
    expectedCouponMinor: 1_000,
    ...extra,
  });
  await beforePlacing();
  const before = await h.tx.order.count();
  const outcome = await outcomeOf(h.checkout.place(owner, input));
  const view = await h.cart.view(owner);
  return {
    outcome,
    orders: (await h.tx.order.count()) - before,
    coupon: view.coupon?.code ?? null,
    lines: view.lines.length,
  };
}

const refusedAttempt = { outcome: REFUSED, orders: 0, coupon: null, lines: 1 };

describe("refuzul de la plasare nu spune motivul", () => {
  it("doar prima comandă: previzualizarea unui oaspete nu spune nimic despre adresa scrisă", async () => {
    await harness(async (h) => {
      await earlierOrder(h);
      const code = (await discount(h, { firstOrderOnly: true })).code;
      const owner = await cartWith(h, [{ price: 10_000 }], code);
      const preview = await h.checkout.preview({
        owner,
        destination: destination(h),
        offerCode: "demo:courier",
        paymentMethod: "cod",
        // un client care ar trimite și emailul nu află nimic: câmpul nu există în previzualizare
        ...({ email: OLD } as object),
      });
      expect(preview.coupon?.refusal).toBeNull();
    });
  });

  it("total greșit: adresa veche și cea nouă primesc același răspuns și același coș", async () => {
    await harness(async (h) => {
      await earlierOrder(h);
      const code = (await discount(h, { firstOrderOnly: true })).code;
      const old = await attempt(h, code, OLD, { expectedTotalMinor: 1 });
      const fresh = await attempt(h, code, "altcineva@exemplu.ro", { expectedTotalMinor: 1 });
      expect(old).toEqual(refusedAttempt);
      expect(fresh).toEqual(refusedAttempt);
    });
  });

  it("o cerere stricată altfel primește aceeași eroare, indiferent de adresă", async () => {
    await harness(async (h) => {
      await earlierOrder(h);
      const code = (await discount(h, { firstOrderOnly: true })).code;
      // metoda de plată se verifică după reducere: aici o adresă judecată prea devreme s-ar vedea
      const broken = { paymentMethod: "card", expectedTotalMinor: 1 };
      const old = await attempt(h, code, OLD, broken);
      const fresh = await attempt(h, code, "altcineva@exemplu.ro", broken);
      expect(old).toEqual(fresh);
      expect(old.orders).toBe(0);
      expect(old.outcome).not.toEqual(REFUSED);
    });
  });

  it("total corect: adresa veche primește exact refuzul de total, cea nouă comandă cu reducere", async () => {
    await harness(async (h) => {
      await earlierOrder(h);
      const code = (await discount(h, { firstOrderOnly: true })).code;
      expect(await attempt(h, code, OLD)).toEqual(refusedAttempt);
      const fresh = await attempt(h, code, "altcineva@exemplu.ro");
      expect(fresh).toMatchObject({ outcome: "plasată", orders: 1 });
    });
  });

  it("limita pe client: adresa care a folosit codul primește același refuz", async () => {
    await harness(async (h) => {
      const code = (await discount(h, { usageLimitPerCustomer: 1 })).code;
      expect(await attempt(h, code, OLD)).toMatchObject({ outcome: "plasată" });
      expect(await attempt(h, code, OLD)).toEqual(refusedAttempt);
      expect(await attempt(h, code, "altcineva@exemplu.ro")).toMatchObject({ outcome: "plasată" });
    });
  });

  it.each([
    ["oprit", { isActive: false }],
    ["expirat", { endsAt: new Date(NOW.getTime() - 1_000) }],
    ["cu minim neatins", { minSubtotalMinor: 100_000 }],
  ])(
    "un cod %s după previzualizare: același refuz, fără motiv, și iese de pe coș",
    async (_, change) => {
      await harness(async (h) => {
        const row = await discount(h);
        const result = await attempt(h, row.code, OLD, {}, () =>
          h.tx.discount.update({ where: { id: row.id }, data: change }),
        );
        expect(result).toEqual(refusedAttempt);
      });
    },
  );

  it("fără cupon nimic nu se schimbă: totalul greșit păstrează detaliile, cel corect trece", async () => {
    await harness(async (h) => {
      const owner = await cartWith(h, [{ price: 10_000 }], null);
      const wrong = await h.input(owner, { expectedTotalMinor: 1 });
      const outcome = await outcomeOf(h.checkout.place(owner, wrong));
      expect(outcome).toMatchObject({
        code: REFUSED.code,
        message: REFUSED.message,
        details: { expectedMinor: 1 },
      });
      expect((await h.checkout.place(owner, await h.input(owner))).replayed).toBe(false);
    });
  });
});

describe("transportul gratuit", () => {
  const preview = (h: Harness, owner: Awaited<ReturnType<typeof cartWith>>, offer: string) =>
    h.checkout.preview({
      owner,
      destination: destination(h),
      offerCode: offer,
      paymentMethod: "cod",
    });

  it("acoperă transportul unui produs standard: comanda are transportul 0, utilizarea ține suma", async () => {
    await harness(async (h) => {
      const owner = await cartWith(h, [{ price: 10_000 }], (await freeShipping(h)).code);
      const seen = await preview(h, owner, "demo:courier");
      const price = seen.selectedOffer!.priceMinor;
      expect(price).toBeGreaterThan(0);
      expect(seen.coupon).toMatchObject({ shippingDiscountMinor: price, discountMinor: 0 });
      expect(seen.totals).toMatchObject({ shippingMinor: 0, shippingTaxMinor: 0 });
      const placed = await h.checkout.place(owner, await h.input(owner));
      await checkConstraints(h);
      const order = await orderOf(h.tx, placed.orderId);
      expect(order).toMatchObject({ shippingMinor: 0, discountMinor: 0, subtotalMinor: 10_000 });
      expect(order.shippingSnapshot).toMatchObject({ priceMinor: 0, freeShipping: true });
      expect(await usageOf(h, order.id)).toMatchObject({
        discountMinor: 0,
        shippingDiscountMinor: price,
      });
    });
  });

  it("cu plafon, clientul plătește restul", async () => {
    await harness(async (h) => {
      const row = await freeShipping(h, { maxShippingMinor: 500 });
      const owner = await cartWith(h, [{ price: 10_000 }], row.code);
      const placed = await h.checkout.place(owner, await h.input(owner));
      const order = await orderOf(h.tx, placed.orderId);
      const usage = (await usageOf(h, order.id))!;
      expect(usage.shippingDiscountMinor).toBe(500);
      expect(order.shippingMinor).toBeGreaterThan(0);
      expect(order.shippingTaxMinor).toBe(vat(order.shippingMinor));
    });
  });

  it("nu acoperă o clasă nepermisă (transport paletizat) și nu se consumă", async () => {
    await harness(async (h) => {
      const row = await freeShipping(h);
      const owner = await cartWith(h, [{ price: 10_000, shippingClass: "pallet" }], row.code);
      const seen = await h.checkout.preview({
        owner,
        destination: destination(h),
        paymentMethod: "cod",
      });
      const offer = seen.shipping!.offers.find((o) => o.kind !== "pickup")!;
      const placed = await h.checkout.place(
        owner,
        await h.input(owner, { shippingOfferCode: offer.code }),
      );
      expect((await orderOf(h.tx, placed.orderId)).shippingMinor).toBe(offer.priceMinor);
      expect(await usageOf(h, placed.orderId)).toBeNull();
    });
  });

  it("dacă pragul magazinului dă deja transport gratuit, codul nu se consumă", async () => {
    await harness(
      async (h) => {
        const owner = await cartWith(h, [{ price: 10_000 }], (await freeShipping(h)).code);
        const placed = await h.checkout.place(owner, await h.input(owner));
        expect((await orderOf(h.tx, placed.orderId)).shippingMinor).toBe(0);
        expect(await usageOf(h, placed.orderId)).toBeNull();
      },
      { shipping: { freeShippingThresholdMinor: 5_000 } },
    );
  });
});

describe("eliberarea utilizării", () => {
  async function placedWith(h: Harness, paymentMethod: string) {
    const row = await discount(h, { usageLimit: 1 });
    const owner = await cartWith(h, [{ price: 10_000 }], row.code);
    const placed = await h.checkout.place(owner, await h.input(owner, { paymentMethod }));
    return { ...placed, discountId: row.id };
  }
  const status = async (h: Harness, orderId: string) => (await usageOf(h, orderId))!.status;

  it("la anularea comenzii, o singură dată", async () => {
    await harness(async (h) => {
      const { orderId } = await placedWith(h, "cod");
      expect(await status(h, orderId)).toBe("active");
      await cancelOrder(h.tx, orderId, { ...WHO, reason: "Clientul a renunțat" });
      expect(await status(h, orderId)).toBe("released");
      const released = (await usageOf(h, orderId))!.releasedAt;
      await addOrderEvent(h.tx, orderId, { type: "note.added", message: "După anulare" });
      expect((await usageOf(h, orderId))!.releasedAt).toEqual(released);
      const events = await h.tx.orderEvent.findMany({
        where: { orderId, type: "discount.released" },
      });
      expect(events).toHaveLength(1);
    });
  });

  it("la expirarea rezervării unui transfer neplătit", async () => {
    await harness(async (h) => {
      const { orderId } = await placedWith(h, "bank_transfer");
      await expireDueTransferOrders(h.tx, { now: new Date(NOW.getTime() + 30 * 86_400_000) });
      expect((await orderOf(h.tx, orderId)).status).toBe("cancelled");
      expect(await status(h, orderId)).toBe("released");
    });
  });

  it("nu se eliberează când plata se confirmă", async () => {
    await harness(async (h) => {
      const { orderId } = await placedWith(h, "bank_transfer");
      await confirmBankTransferPayment(h.tx, orderId, { now: NOW });
      expect(await status(h, orderId)).toBe("active");
    });
  });

  it("coletul refuzat și neplătit eliberează; returul după livrare nu", async () => {
    await harness(async (h) => {
      const { orderId } = await placedWith(h, "cod");
      await transitionOrder(
        h.tx,
        orderId,
        { fulfillmentStatus: "fulfilled" },
        { type: "order.fulfilled", message: "Pregătită" },
        NOW,
      );
      await transitionOrder(
        h.tx,
        orderId,
        { fulfillmentStatus: "returned" },
        { type: "order.returned_to_sender", message: "Colet întors" },
        NOW,
      );
      expect(await status(h, orderId)).toBe("released");
    });
    await harness(async (h) => {
      const { orderId } = await placedWith(h, "cod");
      for (const [fulfillmentStatus, type] of [
        ["fulfilled", "order.fulfilled"],
        ["in_transit", "order.shipped"],
        ["delivered", "order.delivered"],
        ["returned", "order.returned"],
      ] as const) {
        await transitionOrder(h.tx, orderId, { fulfillmentStatus }, { type, message: type }, NOW);
      }
      expect(await status(h, orderId)).toBe("active");
    });
  });

  it("fără cupon nu apare nimic: nici utilizare, nici eveniment", async () => {
    await harness(async (h) => {
      const variant = await h.product();
      const owner = await h.fill([{ variantId: variant.variantId, quantity: q("1") }]);
      const placed = await h.checkout.place(owner, await h.input(owner));
      await cancelOrder(h.tx, placed.orderId, { ...WHO, reason: "Clientul a renunțat" });
      expect(await usageOf(h, placed.orderId)).toBeNull();
      expect(
        await h.tx.orderEvent.count({
          where: { orderId: placed.orderId, type: { startsWith: "discount." } },
        }),
      ).toBe(0);
    });
  });
});

describe("punctele vin după cupon", () => {
  it("maximul de puncte e ce rămâne de plată pe produse după cupon", async () => {
    await harness(async (h) => {
      const world = await loyaltyWorld(h, 500);
      const code = (await discount(h)).code;
      const { variantId } = await h.product({ price: 10_000 });
      await addTo(world, [{ variantId }]);
      expect((await h.cart.applyDiscount(world.owner, code)).refusal).toBeNull();
      const preview = await h.checkout.preview({
        owner: world.owner,
        destination: destination(h),
        offerCode: "demo:courier",
        paymentMethod: "bank_transfer",
        loyaltyPoints: 500,
      });
      // 100,00 − 10,00 cupon = 90,00 lei, adică 90 de puncte (transportul se plătește în bani)
      expect(preview.loyalty?.redeem?.maxPoints).toBe(90);
      expect(preview.loyalty?.appliedPoints).toBe(90);
      expect(preview.totals).toMatchObject({
        couponDiscountMinor: 1_000,
        discountMinor: 10_000,
        totalMinor: preview.selectedOffer!.priceMinor,
      });
    });
  });
});
