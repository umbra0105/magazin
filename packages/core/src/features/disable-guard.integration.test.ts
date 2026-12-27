import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { cancelOrder } from "../orders/order-actions";
import { confirmBankTransferPayment } from "../orders/order-payments";
import { markOrderPickedUp } from "../orders/order-pickup";
import { NOW, harness, type Harness } from "../test-utils/checkout-fixtures";
import {
  addTo,
  destination,
  digitalOnlyInput,
  userWorld,
  type World,
} from "../test-utils/digital-checkout";
import { enableLoyalty, givePoints } from "../test-utils/loyalty-fixtures";
import { addGift, enableVouchers, makeVoucher } from "../test-utils/voucher-fixtures";
import { createDueVouchers } from "../vouchers/voucher-purchase";
import { VOUCHER_CONSENT_DEFAULT_VERSION } from "../vouchers/voucher-settings";
import { readDisableBlockers, type ImpactLine } from "./disable-impact";
import { FeatureDisableBlockedError } from "./disable-errors";
import { FeatureFlagService } from "./feature-flag-service";
import { createPrismaFeatureFlagStore } from "./prisma-store";
import type { FeatureKey } from "./registry";

/**
 * Mini-faza `functii-optionale`, varianta A (decizia utilizatorului, 2026-12-27): «Vouchere cadou» și «Puncte de loialitate» nu se
 * pot opri cât există sold neexpirat SAU ceva în curs (vouchere cumpărate și neemise, comenzi neîncheiate care folosesc sau
 * cumpără voucher ori puncte, puncte în așteptare). Refuzul e în depozitul de flag-uri, deci orice cale de scriere trece prin el.
 *
 * Pe Postgres real, în tranzacție anulată; baza poate avea date rămase de la alte teste, de aceea numărătorile se compară
 * ÎNAINTE și DUPĂ, niciodată cu o valoare fixă.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const DAY = 86_400_000;
const DEMO_CARD = { code: "demo", mode: "demo" } as const;
const ADMIN = "admin@test.ro";

const noCache = {
  get: async () => null,
  set: async () => undefined,
  del: async () => undefined,
};

const flags = (h: Harness, at = NOW) =>
  new FeatureFlagService(createPrismaFeatureFlagStore(h.tx, { now: () => at }), noCache);

const enabledInDb = async (h: Harness, key: FeatureKey) =>
  (await h.tx.featureFlag.findUnique({ where: { key } }))?.enabled === true;

interface Totals {
  count: number;
  amountMinor: number;
  points: number;
}

async function totals(h: Harness, key: FeatureKey, code: ImpactLine["code"], at = NOW) {
  const line = (await readDisableBlockers(h.tx, key, at)).find((entry) => entry.code === code);
  return {
    count: line?.count ?? 0,
    amountMinor: line?.amountMinor ?? 0,
    points: line?.points ?? 0,
  } satisfies Totals;
}

const delta = (before: Totals, after: Totals): Totals => ({
  count: after.count - before.count,
  amountMinor: after.amountMinor - before.amountMinor,
  points: after.points - before.points,
});

const NOTHING: Totals = { count: 0, amountMinor: 0, points: 0 };

const scene = <T>(fn: (h: Harness, world: World) => Promise<T>) =>
  harness(async (h) => fn(h, await userWorld(h)), { settings: { cardProvider: DEMO_CARD } });

/** O comandă cu ridicare personală, plătită prin transfer (cu voucher sau cu puncte dacă se cer). */
async function placePickup(
  h: Harness,
  world: World,
  ask: { voucherCode?: string; points?: number } = {},
): Promise<string> {
  const base = {
    owner: world.owner,
    destination: destination(h),
    paymentMethod: "bank_transfer" as const,
    ...(ask.voucherCode ? { voucherCode: ask.voucherCode } : {}),
    ...(ask.points ? { loyaltyPoints: ask.points } : {}),
  };
  const first = await h.checkout.preview(base);
  const pickup = first.shipping?.offers.find((o) => o.kind === "pickup");
  const preview = await h.checkout.preview({ ...base, offerCode: pickup?.code ?? null });
  const amount = preview.voucher?.applied?.amountMinor;
  const input = await h.input(world.owner, {
    paymentMethod: "bank_transfer",
    ...(pickup ? { shippingOfferCode: pickup.code } : {}),
    expectedTotalMinor: preview.totals!.totalMinor,
    ...(ask.voucherCode
      ? { voucher: { code: ask.voucherCode, expectedAmountMinor: amount ?? 1 } }
      : {}),
    ...(ask.points ? { loyaltyPoints: ask.points } : {}),
  });
  return (await h.checkout.place(world.owner, input)).orderId;
}

/** Cumpără un voucher (doar digital, deci fără livrare), cu transfer bancar încă neconfirmat și bifa separată. */
async function buyGift(h: Harness, world: World): Promise<string> {
  await addGift(h, world.owner, 20_000);
  const input = await digitalOnlyInput(world, {
    paymentMethod: "bank_transfer",
    voucherConsent: { accepted: true, version: VOUCHER_CONSENT_DEFAULT_VERSION },
  });
  return (await h.checkout.place(world.owner, input)).orderId;
}

const cancel = (h: Harness, orderId: string) =>
  cancelOrder(h.tx, orderId, { reason: "cerere client", actorLabel: ADMIN, now: NOW });

/** Ridicată (deci livrată); întoarce momentul consemnat al livrării, de la care curge fereastra de retur. */
async function pickedUp(h: Harness, orderId: string): Promise<Date> {
  await markOrderPickedUp(h.tx, orderId, ADMIN, NOW);
  const event = await h.tx.orderEvent.findFirstOrThrow({
    where: { orderId, type: "order.picked_up" },
    select: { createdAt: true },
  });
  return event.createdAt;
}

const after = (moment: Date, days: number) => new Date(moment.getTime() + days * DAY);

async function refused(h: Harness, key: FeatureKey): Promise<void> {
  const error = await flags(h)
    .setEnabled(key, false)
    .then(
      () => null,
      (e: unknown) => e,
    );
  expect(error).toBeInstanceOf(FeatureDisableBlockedError);
  expect((error as FeatureDisableBlockedError).code).toBe("FEATURE_DISABLE_BLOCKED");
  expect((error as FeatureDisableBlockedError).blockers.length).toBeGreaterThan(0);
  // la vouchere refuzul spune și cum se oprește doar vânzarea (probat în `voucher-product-draft`)
  const message = (error as FeatureDisableBlockedError).message;
  if (key === "vouchers") expect(message).toContain("«Ciornă»");
  else expect(message).not.toContain("Ciornă");
  expect(await enabledInDb(h, key)).toBe(true);
}

describe("vouchere: sold", () => {
  it("un voucher activ cu sold: numărat, cu suma, și oprirea e refuzată; flag-ul rămâne pornit", async () => {
    await scene(async (h) => {
      await enableVouchers(h.tx);
      const before = await totals(h, "vouchers", "vouchers_balance");
      await makeVoucher(h.tx, 20_000);
      expect(delta(before, await totals(h, "vouchers", "vouchers_balance"))).toEqual({
        count: 1,
        amountMinor: 20_000,
        points: 0,
      });
      await refused(h, "vouchers");
    });
  });

  it("un voucher expirat nu mai blochează (nu mai e nimic de pierdut)", async () => {
    await scene(async (h) => {
      await enableVouchers(h.tx);
      const before = await totals(h, "vouchers", "vouchers_balance");
      await makeVoucher(h.tx, 20_000, { expiresInDays: 1 });
      const later = after(NOW, 2);
      expect((await totals(h, "vouchers", "vouchers_balance", later)).amountMinor).toBeLessThan(
        before.amountMinor + 20_000,
      );
      expect((await totals(h, "vouchers", "vouchers_balance")).amountMinor).toBe(
        before.amountMinor + 20_000,
      );
    });
  });
});

describe("vouchere: în curs", () => {
  it("comandă care cumpără un voucher, neplătită: blochează; anulată: nu mai blochează", async () => {
    await scene(async (h, world) => {
      await enableVouchers(h.tx);
      const before = await totals(h, "vouchers", "vouchers_to_issue");
      const orderId = await buyGift(h, world);
      expect(delta(before, await totals(h, "vouchers", "vouchers_to_issue"))).toEqual({
        count: 1,
        amountMinor: 20_000,
        points: 0,
      });
      await refused(h, "vouchers");
      await cancel(h, orderId);
      expect(delta(before, await totals(h, "vouchers", "vouchers_to_issue"))).toEqual(NOTHING);
    });
  });

  it("plătit și încă neemis: blochează; după emitere trece la sold", async () => {
    await scene(async (h, world) => {
      await enableVouchers(h.tx);
      const before = await totals(h, "vouchers", "vouchers_to_issue");
      const balance = await totals(h, "vouchers", "vouchers_balance");
      const orderId = await buyGift(h, world);
      await confirmBankTransferPayment(h.tx, orderId, { now: NOW });
      expect(delta(before, await totals(h, "vouchers", "vouchers_to_issue")).count).toBe(1);
      await createDueVouchers(h.tx, { now: NOW });
      expect(delta(before, await totals(h, "vouchers", "vouchers_to_issue"))).toEqual(NOTHING);
      expect(delta(balance, await totals(h, "vouchers", "vouchers_balance")).amountMinor).toBe(
        20_000,
      );
    });
  });

  it("comandă neîncheiată care a folosit tot voucherul: blochează și cu sold 0, până trece fereastra de retur", async () => {
    await scene(async (h, world) => {
      await enableVouchers(h.tx);
      const voucher = await makeVoucher(h.tx, 10_000);
      const { variantId } = await h.product({ price: 30_000 });
      await addTo(world, [{ variantId }]);
      const before = await totals(h, "vouchers", "voucher_orders_open");
      const orderId = await placePickup(h, world, { voucherCode: voucher.code });
      const row = await h.tx.voucher.findUniqueOrThrow({ where: { id: voucher.id } });
      expect(row.balanceMinor).toBe(0);
      expect(delta(before, await totals(h, "vouchers", "voucher_orders_open"))).toEqual({
        count: 1,
        amountMinor: 10_000,
        points: 0,
      });
      await refused(h, "vouchers");

      await confirmBankTransferPayment(h.tx, orderId, { now: NOW });
      const delivered = await pickedUp(h, orderId);
      // în fereastra de retur, un retur ar pune banii înapoi pe voucher: încă în curs
      expect(
        delta(before, await totals(h, "vouchers", "voucher_orders_open", after(delivered, 1)))
          .count,
      ).toBe(1);
      expect(
        delta(before, await totals(h, "vouchers", "voucher_orders_open", after(delivered, 30)))
          .count,
      ).toBe(0);

      // un retur deschis ține comanda în curs și după fereastră
      await h.tx.returnRequest.create({
        data: { orderId, userId: world.userId, clientKey: randomUUID() },
      });
      expect(
        delta(before, await totals(h, "vouchers", "voucher_orders_open", after(delivered, 30)))
          .count,
      ).toBe(1);
    });
  });
});

describe("puncte: sold", () => {
  it("un client cu puncte: clienți, puncte și valoarea lor; oprirea e refuzată", async () => {
    await scene(async (h, world) => {
      await enableLoyalty(h.tx);
      const before = await totals(h, "loyalty", "points_balance");
      await givePoints(h.tx, world.userId, 500);
      expect(delta(before, await totals(h, "loyalty", "points_balance"))).toEqual({
        count: 1,
        points: 500,
        amountMinor: 500 * 100,
      });
      await refused(h, "loyalty");
    });
  });

  it("punctele expirate nu mai blochează", async () => {
    await scene(async (h, world) => {
      await enableLoyalty(h.tx);
      const later = after(NOW, 2);
      const before = await totals(h, "loyalty", "points_balance", later);
      await givePoints(h.tx, world.userId, 500, 1);
      expect(delta(before, await totals(h, "loyalty", "points_balance", later))).toEqual(NOTHING);
    });
  });
});

describe("puncte: în curs", () => {
  it("comandă neîncheiată care folosește toate punctele: blochează; anulată: punctele revin în sold", async () => {
    await scene(async (h, world) => {
      await enableLoyalty(h.tx);
      await givePoints(h.tx, world.userId, 100);
      const { variantId } = await h.product({ price: 30_000 });
      await addTo(world, [{ variantId }]);
      const before = await totals(h, "loyalty", "points_orders_open");
      const balance = await totals(h, "loyalty", "points_balance");
      const orderId = await placePickup(h, world, { points: 100 });
      expect(delta(before, await totals(h, "loyalty", "points_orders_open"))).toMatchObject({
        count: 1,
        points: 100,
      });
      expect(delta(balance, await totals(h, "loyalty", "points_balance")).points).toBe(-100);
      await refused(h, "loyalty");
      await cancel(h, orderId);
      expect(delta(before, await totals(h, "loyalty", "points_orders_open"))).toEqual(NOTHING);
      expect(delta(balance, await totals(h, "loyalty", "points_balance")).points).toBe(0);
    });
  });

  it("puncte în așteptare (comandă care va acorda puncte): blochează; anulată: nu mai blochează", async () => {
    await scene(async (h, world) => {
      await enableLoyalty(h.tx);
      const { variantId } = await h.product({ price: 30_000 });
      await addTo(world, [{ variantId }]);
      const before = await totals(h, "loyalty", "points_pending");
      const orderId = await placePickup(h, world);
      const order = await h.tx.order.findUniqueOrThrow({ where: { id: orderId } });
      expect(order.loyaltyPointsToEarn).toBeGreaterThan(0);
      expect(delta(before, await totals(h, "loyalty", "points_pending"))).toMatchObject({
        count: 1,
        points: order.loyaltyPointsToEarn,
      });
      await refused(h, "loyalty");
      await cancel(h, orderId);
      expect(delta(before, await totals(h, "loyalty", "points_pending"))).toEqual(NOTHING);
    });
  });
});

describe("oprire permisă", () => {
  it("fără sold și fără comenzi în curs, ambele se opresc; pornirea e mereu permisă", async () => {
    await scene(async (h) => {
      await enableVouchers(h.tx);
      await enableLoyalty(h.tx);
      // peste un secol tot soldul rămas de la alte teste e expirat, iar comenzile lor se închid aici, în tranzacția anulată
      const later = new Date(NOW.getTime() + 36_500 * DAY);
      await h.tx.order.updateMany({
        where: {
          OR: [
            { voucherId: { not: null } },
            { loyaltyPointsUsed: { gt: 0 } },
            { loyaltyEarnRateMinor: { not: null } },
            { lines: { some: { isGiftVoucher: true } } },
          ],
        },
        data: { status: "cancelled" },
      });
      expect(await readDisableBlockers(h.tx, "vouchers", later)).toEqual([]);
      expect(await readDisableBlockers(h.tx, "loyalty", later)).toEqual([]);
      await flags(h, later).setEnabled("vouchers", false);
      await flags(h, later).setEnabled("loyalty", false);
      expect(await enabledInDb(h, "vouchers")).toBe(false);
      expect(await enabledInDb(h, "loyalty")).toBe(false);
      // deja oprită: o nouă oprire nu verifică nimic și nu refuză
      await makeVoucher(h.tx, 20_000);
      await flags(h).setEnabled("vouchers", false);
      await flags(h).setEnabled("vouchers", true);
      expect(await enabledInDb(h, "vouchers")).toBe(true);
    });
  });

  it("celelalte funcții se opresc fără verificare, chiar cu sold de vouchere în bază", async () => {
    await scene(async (h) => {
      await enableVouchers(h.tx);
      await makeVoucher(h.tx, 20_000);
      expect(await readDisableBlockers(h.tx, "blog", NOW)).toEqual([]);
      await flags(h).setEnabled("blog", true);
      await flags(h).setEnabled("blog", false);
      expect(await enabledInDb(h, "blog")).toBe(false);
    });
  });
});
