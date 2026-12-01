import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { vatFromGross } from "@ecom/shared";
import { DIGITAL_CONSENT_DEFAULT_VERSION } from "../digital/digital-rules";
import { NOW, codeOf, harness, orderOf, type Harness } from "../test-utils/checkout-fixtures";
import {
  addTo,
  billingAddress,
  destination,
  digitalOnlyInput,
  userWorld,
  type World,
} from "../test-utils/digital-checkout";
import { givePoints, enableLoyalty, putInGroup } from "../test-utils/loyalty-fixtures";
import {
  GIFT,
  addGift,
  enableVouchers,
  makeVoucher,
  voucherState,
  voucherVariant,
} from "../test-utils/voucher-fixtures";
import { VOUCHER_CONSENT_DEFAULT_TEXT, VOUCHER_CONSENT_DEFAULT_VERSION } from "./voucher-settings";

/**
 * Voucherul la checkout (Faza 15c), pe Postgres real (tranzacție anulată, cu verificările de la COMMIT forțate). Voucherul e o
 * PLATĂ: totalul comenzii și TVA-ul ei rămân cele dinainte; se schimbă doar ce se plătește în bani. Cifrele sunt calculate de
 * mână în comentarii; transportul e cel al curierului DEMO (citit din previzualizare).
 */
const db = getDb();
afterAll(() => db.$disconnect());

const DEMO_CARD = { code: "demo", mode: "demo" } as const;

const force = async (h: Harness) => {
  await h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  await h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL DEFERRED");
};

/** Un client cu cont și voucherele pornite. */
const scene = <T>(
  fn: (h: Harness, world: World) => Promise<T>,
  options: Parameters<typeof harness>[1] = {},
) =>
  harness(
    async (h) => {
      await enableVouchers(h.tx);
      const result = await fn(h, await userWorld(h));
      await force(h);
      return result;
    },
    { settings: { cardProvider: DEMO_CARD }, ...options },
  );

type Method = "cod" | "bank_transfer" | "card" | "voucher";

interface Ask {
  method?: Method;
  offer?: "courier" | "pickup";
  code?: string;
  points?: number;
}

/** Previzualizarea cu oferta aleasă (curier, implicit). */
async function previewOf(h: Harness, world: World, ask: Ask = {}) {
  const base = {
    owner: world.owner,
    destination: destination(h),
    paymentMethod: ask.method ?? "card",
    ...(ask.code ? { voucherCode: ask.code } : {}),
    ...(ask.points ? { loyaltyPoints: ask.points } : {}),
  };
  const first = await h.checkout.preview(base);
  const offer = first.shipping?.offers.find((o) =>
    ask.offer === "pickup" ? o.kind === "pickup" : o.kind !== "pickup",
  );
  const preview = await h.checkout.preview({ ...base, offerCode: offer?.code ?? null });
  return { preview, offer };
}

/** Plasează comanda așa cum o vede clientul: totalul și suma de voucher afișate. */
async function placeAs(
  h: Harness,
  world: World,
  ask: Ask = {},
  over: Record<string, unknown> = {},
) {
  const { preview, offer } = await previewOf(h, world, ask);
  const amount = preview.voucher?.applied?.amountMinor;
  const input = await h.input(world.owner, {
    paymentMethod: ask.method ?? "card",
    shippingOfferCode: offer?.code ?? "demo:courier",
    expectedTotalMinor: preview.totals?.totalMinor ?? 1,
    ...(ask.code ? { voucher: { code: ask.code, expectedAmountMinor: amount ?? 1 } } : {}),
    ...(ask.points ? { loyaltyPoints: ask.points } : {}),
    ...over,
  });
  const result = await h.checkout.place(world.owner, input);
  await force(h);
  return { result, order: await orderOf(h.tx, result.orderId), preview, offer, input };
}

/** Partea de pe produs și de pe transport la un singur produs: proporțional, banul în plus la restul cel mai mare. */
function twoParts(amount: number, product: number, shipping: number): [number, number] {
  const total = product + shipping;
  const a = Math.floor((amount * product) / total);
  const b = Math.floor((amount * shipping) / total);
  if (a + b === amount) return [a, b];
  return (amount * product) % total >= (amount * shipping) % total ? [a + 1, b] : [a, b + 1];
}

const product = (h: Harness, price = 30_000) => h.product({ price });

describe("voucher parțial", () => {
  it("200,00 pe o comandă de 300,00 + transport: sold 0, restul cu cardul", async () => {
    await scene(async (h, world) => {
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const voucher = await makeVoucher(h.tx, 20_000);
      const { preview, offer, order } = await placeAs(h, world, { code: voucher.code });
      const shipping = offer!.priceMinor;
      const total = 30_000 + shipping;
      expect(preview.voucher).toMatchObject({
        offered: true,
        error: null,
        applied: {
          lastFour: voucher.code.slice(-4),
          balanceMinor: 20_000,
          amountMinor: 20_000,
          remainingMinor: 0,
          payableMinor: total - 20_000,
        },
      });
      expect(JSON.stringify(preview)).not.toContain(voucher.code);
      const [onProduct, onShipping] = twoParts(20_000, 30_000, shipping);
      // totalul comenzii și TVA-ul rămân cele dinaintea voucherului
      expect(order).toMatchObject({
        totalMinor: total,
        taxMinor: vatFromGross(30_000, 2100) + vatFromGross(shipping, 2100),
        discountMinor: 0,
        paymentMethod: "card",
        paymentStatus: "pending",
        voucherId: voucher.id,
        voucherAmountMinor: 20_000,
        voucherShippingMinor: onShipping,
      });
      expect(order.lines.map((l) => l.voucherShareMinor)).toEqual([onProduct]);
      expect(order.payments).toMatchObject([{ method: "card", amountMinor: total - 20_000 }]);
      expect(await voucherState(h.tx, voucher.id)).toEqual(["used", 0]);
    });
  });

  it("transfer bancar: plata în așteptare e restul; codul se acceptă cu litere mici, spații și liniuțe", async () => {
    await scene(async (h, world) => {
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const voucher = await makeVoucher(h.tx, 20_000);
      const typed = ` ${voucher.code.toLowerCase().match(/.{4}/g)!.join("-")} `;
      const { order } = await placeAs(h, world, { code: typed, method: "bank_transfer" });
      expect(order.payments).toMatchObject([
        { method: "bank_transfer", amountMinor: order.totalMinor - 20_000, status: "pending" },
      ]);
      expect(await voucherState(h.tx, voucher.id)).toEqual(["used", 0]);
    });
  });

  it("reducerea de grup se aplică întâi, apoi voucherul (e plată, nu reducere)", async () => {
    await scene(async (h, world) => {
      await putInGroup(h.tx, world.userId, {
        pricingType: "discount",
        discountBps: 500,
        earnsLoyaltyPoints: true,
      });
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const voucher = await makeVoucher(h.tx, 20_000);
      const { order, offer } = await placeAs(h, world, { code: voucher.code });
      // 300,00 − 5% = 285,00; voucherul 200,00 nu schimbă totalul
      expect(order.subtotalMinor).toBe(28_500);
      expect(order.totalMinor).toBe(28_500 + offer!.priceMinor);
      expect(order.payments[0]!.amountMinor).toBe(order.totalMinor - 20_000);
    });
  });
});

describe("comandă acoperită integral", () => {
  it("500,00 pe 300,00 cu ridicare: se folosesc 300,00, rămân 200,00; metoda «voucher», plătită la plasare, fără plată", async () => {
    await scene(async (h, world) => {
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const voucher = await makeVoucher(h.tx, 50_000);
      const shown = await previewOf(h, world, { code: voucher.code, offer: "pickup" });
      expect(shown.preview.methods).toEqual([{ method: "voucher", available: true }]);
      expect(shown.preview.voucher!.applied).toMatchObject({
        amountMinor: 30_000,
        remainingMinor: 20_000,
        payableMinor: 0,
      });
      const { order, result } = await placeAs(h, world, {
        code: voucher.code,
        offer: "pickup",
        method: "voucher",
      });
      expect(result.paymentId).toBeNull();
      expect(order).toMatchObject({
        paymentMethod: "voucher",
        status: "confirmed",
        paymentStatus: "paid",
        totalMinor: 30_000,
        voucherAmountMinor: 30_000,
        voucherShippingMinor: 0,
        reservationExpiresAt: null,
        paymentRetryDeadlineAt: null,
      });
      expect(order.payments).toEqual([]);
      expect(order.events.map((e) => e.type)).toEqual(
        expect.arrayContaining(["order.placed", "payment.confirmed"]),
      );
      // stocul e angajat direct, ca la orice comandă confirmată; nu rămâne nicio rezervare
      expect(order.stockCommitments.map((c) => c.status)).toEqual(["open"]);
      expect(order.stockReservations).toEqual([]);
      expect(await voucherState(h.tx, voucher.id)).toEqual(["active", 20_000]);
    });
  });

  it("acoperă și transportul", async () => {
    await scene(async (h, world) => {
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const voucher = await makeVoucher(h.tx, 100_000);
      const { order, offer } = await placeAs(h, world, { code: voucher.code, method: "voucher" });
      expect(offer!.priceMinor).toBeGreaterThan(0);
      expect(order).toMatchObject({
        voucherAmountMinor: 30_000 + offer!.priceMinor,
        voucherShippingMinor: offer!.priceMinor,
        paymentStatus: "paid",
      });
      expect(order.lines.map((l) => l.voucherShareMinor)).toEqual([30_000]);
    });
  });

  it("o metodă greșită e refuzată: card când voucherul acoperă tot, «voucher» când nu acoperă", async () => {
    await scene(async (h, world) => {
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const big = await makeVoucher(h.tx, 100_000);
      const small = await makeVoucher(h.tx, 1_000);
      expect(await codeOf(placeAs(h, world, { code: big.code, method: "card" }))).toBe(
        "ORDER_PAYMENT_METHOD_UNKNOWN",
      );
      expect(await codeOf(placeAs(h, world, { code: small.code, method: "voucher" }))).toBe(
        "ORDER_PAYMENT_METHOD_UNKNOWN",
      );
      expect(await codeOf(placeAs(h, world, { method: "voucher" }))).toBe(
        "ORDER_PAYMENT_METHOD_UNKNOWN",
      );
      expect(await voucherState(h.tx, big.id)).toEqual(["active", 100_000]);
    });
  });
});

describe("rambursul și pragul de transport", () => {
  it("cu voucher aplicat rambursul nu se oferă deloc și e refuzat pe server", async () => {
    await scene(async (h, world) => {
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const voucher = await makeVoucher(h.tx, 20_000);
      const without = await previewOf(h, world, { method: "cod" });
      expect(without.preview.methods!.map((m) => m.method)).toContain("cod");
      const shown = await previewOf(h, world, { method: "cod", code: voucher.code });
      expect(shown.preview.methods!.map((m) => m.method)).toEqual(["card", "bank_transfer"]);
      expect(await codeOf(placeAs(h, world, { code: voucher.code, method: "cod" }))).toBe(
        "ORDER_PAYMENT_METHOD_UNKNOWN",
      );
      expect(await voucherState(h.tx, voucher.id)).toEqual(["active", 20_000]);
    });
  });

  it("pragul de transport gratuit se calculează înainte de voucher", async () => {
    await scene(
      async (h, world) => {
        await addTo(world, [{ variantId: (await product(h)).variantId }]);
        const voucher = await makeVoucher(h.tx, 20_000);
        const { order, offer } = await placeAs(h, world, { code: voucher.code });
        // 300,00 ≥ prag 250,00, chiar dacă în bani rămân 100,00
        expect(offer!.priceMinor).toBe(0);
        expect(order.shippingMinor).toBe(0);
        expect(order.payments[0]!.amountMinor).toBe(10_000);
      },
      { shipping: { freeShippingThresholdMinor: 25_000 } },
    );
  });
});

describe("codurile care nu merg", () => {
  it("inexistent, expirat, anulat, folosit sau prost scris: același mesaj, fără alt detaliu", async () => {
    await scene(async (h, world) => {
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const expired = await makeVoucher(h.tx, 20_000, { expiresInDays: -1 });
      const used = await makeVoucher(h.tx, 20_000);
      const cancelled = await makeVoucher(h.tx, 20_000);
      const { cancelVoucher, redeemVoucher } = await import("./voucher-ledger");
      await redeemVoucher(h.tx, {
        voucherId: used.id,
        orderId: "o_alta",
        amountMinor: 20_000,
        now: NOW,
      });
      await cancelVoucher(h.tx, {
        voucherId: cancelled.id,
        reason: "test",
        actorId: "u_a",
        now: NOW,
      });
      const seen = new Set<string>();
      for (const code of [
        "AAAAAAAAAAAAAAAA",
        expired.code,
        used.code,
        cancelled.code,
        "prea-scurt",
      ]) {
        const { preview } = await previewOf(h, world, { code });
        seen.add(JSON.stringify([preview.voucher!.applied, preview.voucher!.error]));
        const failure = await codeOf(placeAs(h, world, { code }));
        expect(failure, code === "prea-scurt" ? "format" : "stare").toBe("VOUCHER_INVALID");
      }
      expect([...seen]).toEqual([
        JSON.stringify([null, { code: "VOUCHER_INVALID", message: "Cod invalid sau expirat" }]),
      ]);
    });
  });

  it("soldul schimbat între afișare și plasare: plasarea eșuează cu totul", async () => {
    await scene(async (h, world) => {
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const voucher = await makeVoucher(h.tx, 20_000);
      const { preview, offer } = await previewOf(h, world, { code: voucher.code });
      const input = await h.input(world.owner, {
        paymentMethod: "card",
        shippingOfferCode: offer!.code,
        expectedTotalMinor: preview.totals!.totalMinor,
        voucher: { code: voucher.code, expectedAmountMinor: 20_000 },
      });
      const { redeemVoucher } = await import("./voucher-ledger");
      await redeemVoucher(h.tx, {
        voucherId: voucher.id,
        orderId: "o_alta",
        amountMinor: 5_000,
        now: NOW,
      });
      const before = await h.tx.order.count();
      await expect(h.checkout.place(world.owner, input)).rejects.toThrow(/reia finalizarea/);
      expect(await h.tx.order.count()).toBe(before);
      expect(await voucherState(h.tx, voucher.id)).toEqual(["active", 15_000]);
      expect((await h.cart.view(world.owner)).lines).toHaveLength(1);
    });
  });

  it("aceeași cheie de idempotență: o singură comandă și o singură reținere", async () => {
    await scene(async (h, world) => {
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const voucher = await makeVoucher(h.tx, 20_000);
      const first = await placeAs(h, world, { code: voucher.code });
      const again = await h.checkout.place(world.owner, first.input);
      expect(again).toMatchObject({ orderId: first.result.orderId, replayed: true });
      expect(
        await h.tx.voucherTransaction.count({ where: { voucherId: voucher.id, type: "redeem" } }),
      ).toBe(1);
    });
  });
});

describe("poarta taxMode și flag-ul", () => {
  it.each([
    ["taxMode gol", { taxMode: null }, true],
    ["flag oprit", {}, false],
  ] as const)("%s: fără câmp de cod, folosirea refuzată pe server", async (_name, over, flag) => {
    await scene(async (h, world) => {
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const voucher = await makeVoucher(h.tx, 20_000);
      await enableVouchers(h.tx, over, flag);
      const { preview } = await previewOf(h, world, { code: voucher.code });
      expect(preview.voucher).toBeUndefined();
      expect(await codeOf(placeAs(h, world, { code: voucher.code }))).toBe("VOUCHER_UNAVAILABLE");
      expect(await voucherState(h.tx, voucher.id)).toEqual(["active", 20_000]);
    });
  });

  it("taxMode gol: voucherul cadou nu se poate adăuga, iar unul rămas în coș blochează comanda", async () => {
    await scene(async (h, world) => {
      const variantId = await addGift(h, world.owner);
      await enableVouchers(h.tx, { taxMode: null });
      const view = await h.cart.view(world.owner);
      expect(view.lines[0]!.issues).toEqual([{ type: "unavailable" }]);
      expect(view.canCheckout).toBe(false);
      await h.cart.remove(world.owner, variantId);
      expect(
        await codeOf(h.cart.add(world.owner, { variantId, quantity: "minimum", gift: GIFT })),
      ).toBe("CART_NOT_SELLABLE");
    });
  });

  it("o valoare scoasă din setări nu se mai poate cumpăra", async () => {
    await scene(async (h, world) => {
      const variantId = await voucherVariant(h.tx, 20_000);
      await enableVouchers(h.tx, { denominations: [50_000] });
      expect(
        await codeOf(h.cart.add(world.owner, { variantId, quantity: "minimum", gift: GIFT })),
      ).toBe("CART_NOT_SELLABLE");
    });
  });
});

describe("puncte SAU voucher, niciodată amândouă", () => {
  const withPoints = async (h: Harness, world: World) => {
    await enableLoyalty(h.tx);
    await givePoints(h.tx, world.userId, 500);
    await addTo(world, [{ variantId: (await product(h)).variantId }]);
    return makeVoucher(h.tx, 20_000);
  };

  it("cu voucher aplicat, punctele nu se mai oferă; cu puncte cerute, voucherul e refuzat", async () => {
    await scene(async (h, world) => {
      const voucher = await withPoints(h, world);
      const withVoucher = await previewOf(h, world, { code: voucher.code });
      expect(withVoucher.preview.loyalty).toMatchObject({
        redeem: null,
        appliedPoints: 0,
        blockedByVoucher: true,
      });
      const both = await previewOf(h, world, { code: voucher.code, points: 50 });
      expect(both.preview.voucher).toMatchObject({
        applied: null,
        error: { code: "VOUCHER_WITH_POINTS" },
      });
      expect(both.preview.voucher!.error!.message).toMatch(/fie puncte, fie voucher/);
      expect(both.preview.loyalty!.appliedPoints).toBe(50);
    });
  });

  it("la plasare, amândouă sunt refuzate pe server, în ambele sensuri, fără niciun efect", async () => {
    await scene(async (h, world) => {
      const voucher = await withPoints(h, world);
      // 1. comanda cu puncte primește și un voucher
      expect(
        await codeOf(
          placeAs(
            h,
            world,
            { points: 50 },
            { voucher: { code: voucher.code, expectedAmountMinor: 20_000 } },
          ),
        ),
      ).toBe("VOUCHER_WITH_POINTS");
      // 2. comanda cu voucher primește și puncte
      expect(await codeOf(placeAs(h, world, { code: voucher.code }, { loyaltyPoints: 50 }))).toBe(
        "VOUCHER_WITH_POINTS",
      );
      expect(await voucherState(h.tx, voucher.id)).toEqual(["active", 20_000]);
      expect(
        await h.tx.loyaltyTransaction.count({
          where: { customerId: world.userId, type: "redeem" },
        }),
      ).toBe(0);
    });
  });

  it("punctele de primit se calculează pe banii plătiți efectiv pe produse (voucher împărțit proporțional)", async () => {
    await scene(async (h, world) => {
      await enableLoyalty(h.tx);
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      // ridicare: produse 300,00, voucher 100,00 → în bani pe produse 200,00 → 2 puncte
      const voucher = await makeVoucher(h.tx, 10_000);
      const { order, preview } = await placeAs(h, world, { code: voucher.code, offer: "pickup" });
      expect(preview.loyalty!.earnEstimate).toBe(2);
      expect(order.loyaltyPointsToEarn).toBe(2);
    });
    await scene(async (h, world) => {
      await enableLoyalty(h.tx);
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const voucher = await makeVoucher(h.tx, 12_000);
      const { order, offer } = await placeAs(h, world, { code: voucher.code });
      const [onProduct] = twoParts(12_000, 30_000, offer!.priceMinor);
      expect(order.loyaltyPointsToEarn).toBe(Math.floor((30_000 - onProduct) / 10_000));
      expect(order.loyaltyPointsToEarn).toBeLessThan(3);
    });
  });

  it("o comandă acoperită integral nu aduce puncte", async () => {
    await scene(async (h, world) => {
      await enableLoyalty(h.tx);
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const voucher = await makeVoucher(h.tx, 100_000);
      const { order } = await placeAs(h, world, { code: voucher.code, method: "voucher" });
      expect(order.loyaltyPointsToEarn).toBe(0);
    });
  });
});

describe("cumpărarea unui voucher", () => {
  const consent = {
    voucherConsent: { accepted: true, version: VOUCHER_CONSENT_DEFAULT_VERSION },
  };
  const buy = async (h: Harness, world: World, over: Record<string, unknown> = {}) =>
    digitalOnlyInput(world, { ...consent, ...over });

  it("produs digital: bifa lui separată, destinatar pe linie, fără transport și ramburs, fără puncte și reducere de grup", async () => {
    await scene(async (h, world) => {
      await enableLoyalty(h.tx);
      await givePoints(h.tx, world.userId, 500);
      await putInGroup(h.tx, world.userId, {
        pricingType: "discount",
        discountBps: 700,
        earnsLoyaltyPoints: true,
      });
      await addGift(h, world.owner, 20_000);
      const shown = await h.checkout.preview({
        owner: world.owner,
        destination: null,
        paymentMethod: "card",
        loyaltyPoints: 100,
      });
      expect(shown.view.totals.totalMinor).toBe(20_000);
      expect(shown.loyalty).toMatchObject({ redeem: null, appliedPoints: 0, earnEstimate: 0 });
      expect(shown.methods!.map((m) => m.method)).toEqual(["card", "bank_transfer"]);
      // cu numai vouchere în coș, câmpul de cod nu se oferă
      expect(shown.voucher).toMatchObject({ offered: false });
      expect(shown.giftVoucher).toEqual({
        consent: { text: VOUCHER_CONSENT_DEFAULT_TEXT, version: VOUCHER_CONSENT_DEFAULT_VERSION },
      });

      const input = await buy(h, world);
      // un coș doar cu vouchere nu cere bifa pentru conținut digital
      delete (input as Record<string, unknown>)["digitalConsent"];
      const result = await h.checkout.place(world.owner, input);
      await force(h);
      const order = await orderOf(h.tx, result.orderId);
      expect(order).toMatchObject({
        totalMinor: 20_000,
        taxMinor: 3_471,
        shippingMinor: 0,
        voucherAmountMinor: 0,
        customerId: world.userId,
        voucherConsentText: VOUCHER_CONSENT_DEFAULT_TEXT,
        voucherConsentVersion: VOUCHER_CONSENT_DEFAULT_VERSION,
        digitalConsentAt: null,
        loyaltyPointsToEarn: 0,
        groupAdvantageMinor: 0,
      });
      expect(order.voucherConsentAt).toEqual(NOW);
      expect(order.lines).toMatchObject([
        {
          isGiftVoucher: true,
          isDigital: true,
          giftRecipientEmail: GIFT.recipientEmail,
          giftMessage: GIFT.message,
          lineTotalMinor: 20_000,
          voucherShareMinor: 0,
          loyaltyDiscountMinor: 0,
          loyaltyEarnEligible: false,
        },
      ]);
      // voucherul se creează abia la plata confirmată
      expect(await h.tx.voucher.count({ where: { purchasedOrderId: order.id } })).toBe(0);
    });
  });

  it("fără bifa voucherului (sau cu altă versiune) comanda e refuzată pe server", async () => {
    await scene(async (h, world) => {
      await addGift(h, world.owner);
      for (const voucherConsent of [
        undefined,
        { accepted: false, version: VOUCHER_CONSENT_DEFAULT_VERSION },
        { accepted: true, version: "alta" },
      ]) {
        const input = await digitalOnlyInput(world, voucherConsent ? { voucherConsent } : {});
        expect(await codeOf(h.checkout.place(world.owner, input))).toBe(
          "ORDER_VOUCHER_CONSENT_REQUIRED",
        );
      }
    });
  });

  it("cursul digital și voucherul în același coș cer amândouă bifele", async () => {
    await scene(async (h, world) => {
      await addGift(h, world.owner);
      const course = await h.product({ type: "digital", manageStock: false, price: 5_000 });
      await addTo(world, [{ variantId: course.variantId }]);
      const onlyVoucher = await buy(h, world, { digitalConsent: undefined });
      expect(await codeOf(h.checkout.place(world.owner, onlyVoucher))).toBe(
        "ORDER_DIGITAL_CONSENT_REQUIRED",
      );
      const both = await buy(h, world, {
        digitalConsent: { accepted: true, version: DIGITAL_CONSENT_DEFAULT_VERSION },
      });
      const result = await h.checkout.place(world.owner, both);
      const order = await orderOf(h.tx, result.orderId);
      expect(order.digitalConsentAt).toEqual(NOW);
      expect(order.voucherConsentAt).toEqual(NOW);
    });
  });

  it("destinatarul e obligatoriu și validat; mesajul fără HTML, cel mult 500 de caractere", async () => {
    await scene(async (h, world) => {
      const variantId = await voucherVariant(h.tx);
      for (const gift of [
        undefined,
        { recipientEmail: "nu-e-email", message: "" },
        { recipientEmail: "d@exemplu.test", message: "<b>salut</b>" },
        { recipientEmail: "d@exemplu.test", message: "a".repeat(501) },
      ]) {
        expect(
          await codeOf(h.cart.add(world.owner, { variantId, quantity: "minimum", gift })),
        ).toBe("VOUCHER_RECIPIENT_REQUIRED");
      }
      expect((await h.cart.view(world.owner)).lines).toEqual([]);
    });
  });

  it("cel mult un voucher din fiecare valoare pe comandă; un coș cu voucher nu oferă ramburs", async () => {
    await scene(async (h, world) => {
      const variantId = await addGift(h, world.owner);
      expect(
        await codeOf(h.cart.add(world.owner, { variantId, quantity: "minimum", gift: GIFT })),
      ).toBe("CART_DIGITAL_SINGLE");
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const { preview } = await previewOf(h, world, { method: "bank_transfer" });
      expect(preview.methods!.map((m) => m.method)).toEqual(["card", "bank_transfer"]);
    });
  });

  it("un voucher nu plătește alt voucher: acoperă doar celelalte produse și transportul lor", async () => {
    await scene(async (h, world) => {
      await addGift(h, world.owner, 20_000);
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const voucher = await makeVoucher(h.tx, 100_000);
      const { preview, offer, order } = await placeAs(
        h,
        world,
        { code: voucher.code },
        {
          voucherConsent: { accepted: true, version: VOUCHER_CONSENT_DEFAULT_VERSION },
          billing: { sameAsShipping: false, address: billingAddress(h) },
        },
      );
      const covered = 30_000 + offer!.priceMinor;
      expect(preview.voucher!.applied).toMatchObject({
        amountMinor: covered,
        payableMinor: 20_000,
      });
      expect(order.payments).toMatchObject([{ amountMinor: 20_000 }]);
      const gift = order.lines.find((l) => l.isGiftVoucher)!;
      expect(gift.voucherShareMinor).toBe(0);
      expect(await voucherState(h.tx, voucher.id)).toEqual(["active", 100_000 - covered]);
    });
  });

  it("pe un coș doar cu vouchere, un cod trimis e refuzat", async () => {
    await scene(async (h, world) => {
      await addGift(h, world.owner);
      const voucher = await makeVoucher(h.tx, 100_000);
      const input = await buy(h, world, {
        voucher: { code: voucher.code, expectedAmountMinor: 20_000 },
      });
      expect(await codeOf(h.checkout.place(world.owner, input))).toBe("VOUCHER_NOT_APPLICABLE");
      expect(await voucherState(h.tx, voucher.id)).toEqual(["active", 100_000]);
    });
  });
});

describe("codul voucherului nu iese din checkout", () => {
  /** Orice formă a codului: întreg, grupat sau o bucată mare din el. */
  const shapes = (code: string) => [code, code.replace(/(.{4})(?=.)/g, "$1-"), code.slice(0, 12)];
  const textOf = (value: unknown) =>
    JSON.stringify(value, (_key, v: unknown) => (typeof v === "bigint" ? `${v}` : v)) ?? "";

  it("nici în previzualizare, rezultat, comandă, evenimente, emailuri sau audit", async () => {
    await scene(async (h, world) => {
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const voucher = await makeVoucher(h.tx, 20_000);
      const { preview, result, order } = await placeAs(h, world, { code: voucher.code });
      const stored = [
        preview,
        result,
        order,
        await h.tx.orderEvent.findMany({ where: { orderId: result.orderId } }),
        await h.tx.emailDispatch.findMany({ where: { orderId: result.orderId } }),
        await h.tx.voucherTransaction.findMany({ where: { voucherId: voucher.id } }),
        await h.tx.auditLog.findMany({ where: { entityId: result.orderId } }),
      ];
      const text = textOf(stored);
      for (const shape of shapes(voucher.code)) expect(text).not.toContain(shape);
    });
  });

  it("nici în erorile checkout-ului: cod necunoscut, sold schimbat, voucher cu puncte", async () => {
    await scene(async (h, world) => {
      await addTo(world, [{ variantId: (await product(h)).variantId }]);
      const voucher = await makeVoucher(h.tx, 20_000);
      const unknown = "ABCDEFGHJKLMNPQR";
      const { offer, preview } = await previewOf(h, world, { code: voucher.code });
      const base = {
        paymentMethod: "card",
        shippingOfferCode: offer!.code,
        expectedTotalMinor: preview.totals!.totalMinor,
      };
      const failures: Array<[string, Record<string, unknown>]> = [
        [unknown, { voucher: { code: unknown, expectedAmountMinor: 1 } }],
        [voucher.code, { voucher: { code: voucher.code, expectedAmountMinor: 1 } }],
        [
          voucher.code,
          { voucher: { code: voucher.code, expectedAmountMinor: 20_000 }, loyaltyPoints: 5 },
        ],
      ];
      for (const [code, extra] of failures) {
        const input = await h.input(world.owner, { ...base, ...extra });
        const error = await h.checkout.place(world.owner, input).then(
          () => null,
          (thrown: Error & { details?: unknown }) => thrown,
        );
        expect(error).not.toBeNull();
        const text = textOf([error!.message, error!.stack, error!.details, { ...error }]);
        for (const shape of shapes(code)) expect(text).not.toContain(shape);
      }
      const refused = await previewOf(h, world, { code: unknown });
      for (const shape of shapes(unknown)) expect(textOf(refused.preview)).not.toContain(shape);
    });
  });
});
