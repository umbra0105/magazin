import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb, type PrismaClient } from "@ecom/db";
import { DemoInvoiceProvider } from "@ecom/integrations";
import { InvoiceService, type InvoiceProviderSource } from "../invoicing/invoice-service";
import { cancelOrder } from "../orders/order-actions";
import { confirmBankTransferPayment } from "../orders/order-payments";
import { requestOrderRefund, type OrderRefundDeps } from "../payments/order-refund";
import { confirmManualRefund, requestRefund } from "../payments/refund-service";
import { NOW, codeOf, harness, orderOf, type Harness } from "../test-utils/checkout-fixtures";
import {
  addTo,
  destination,
  digitalOnlyInput,
  digitalProduct,
  userWorld,
  type World,
} from "../test-utils/digital-checkout";
import { setSetting } from "../test-utils/loyalty-fixtures";
import {
  GIFT,
  addGift,
  enableVouchers,
  makeVoucher,
  voucherState,
} from "../test-utils/voucher-fixtures";
import { verifyVoucherBalances, expireDueVouchers } from "./voucher-ledger";
import { createDueVouchers, warnExpiringVouchers, withdrawVoucher } from "./voucher-purchase";
import { VOUCHER_CONSENT_DEFAULT_VERSION } from "./voucher-settings";

/**
 * Viața unui voucher cadou CUMPĂRAT (Faza 15c): creat de job la plata confirmată, o singură dată; anularea comenzii îl
 * anulează dacă e neatins; banii lui nu se pot rambursa cât e activ decât prin retragerea în 14 zile, care îl și anulează;
 * avertizarea de expirare pleacă o singură dată. Pe Postgres real, în tranzacție anulată, cu ceas injectat.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const DAY = 86_400_000;
const ADMIN = "admin@test.ro";
const env = { NODE_ENV: "development", ECOM_DEMO_PAYMENTS: "1" };
const consent = { voucherConsent: { accepted: true, version: VOUCHER_CONSENT_DEFAULT_VERSION } };

const force = async (h: Harness) => {
  await h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  await h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL DEFERRED");
};

async function scene(fn: (h: Harness, world: World) => Promise<void>) {
  await harness(async (h) => {
    await enableVouchers(h.tx);
    const world = await userWorld(h);
    await fn(h, world);
    await force(h);
    expect(await verifyVoucherBalances(h.tx)).toEqual([]);
  });
}

interface Bought {
  orderId: string;
  giftLineId: string;
}

/** Cumpără un voucher de 200,00 lei (plus, opțional, alte produse), cu transfer bancar încă neconfirmat. */
async function buy(
  h: Harness,
  world: World,
  options: { also?: string[]; voucherCode?: string } = {},
): Promise<Bought> {
  await addGift(h, world.owner, 20_000);
  for (const variantId of options.also ?? []) await addTo(world, [{ variantId }]);
  const preview = await h.checkout.preview({
    owner: world.owner,
    destination: null,
    paymentMethod: "bank_transfer",
    ...(options.voucherCode ? { voucherCode: options.voucherCode } : {}),
  });
  const applied = preview.voucher?.applied;
  const input = await digitalOnlyInput(world, {
    ...consent,
    paymentMethod: "bank_transfer",
    ...(options.voucherCode
      ? { voucher: { code: options.voucherCode, expectedAmountMinor: applied!.amountMinor } }
      : {}),
  });
  const placed = await h.checkout.place(world.owner, input);
  await force(h);
  const line = await h.tx.orderLine.findFirstOrThrow({
    where: { orderId: placed.orderId, isGiftVoucher: true },
  });
  return { orderId: placed.orderId, giftLineId: line.id };
}

const pay = (h: Harness, orderId: string) =>
  confirmBankTransferPayment(h.tx, orderId, { now: NOW });

const bought = (h: Harness, lineId: string) =>
  h.tx.voucher.findUnique({ where: { purchasedOrderLineId: lineId } });

const run = (h: Harness, at = NOW) => createDueVouchers(h.tx, { now: at });

async function paidAndIssued(h: Harness, world: World, options: Parameters<typeof buy>[2] = {}) {
  const made = await buy(h, world, options);
  await pay(h, made.orderId);
  await run(h);
  await force(h);
  const voucher = await bought(h, made.giftLineId);
  return { ...made, voucher: voucher! };
}

const refundDeps = (h: Harness, at = NOW): OrderRefundDeps => ({
  db: h.tx,
  getProvider: async () => null,
  now: () => at,
  readLimitMinor: async () => null,
});

const freeRefund = (h: Harness, orderId: string, amountMinor: number) =>
  requestOrderRefund(refundDeps(h), {
    orderId,
    amountMinor,
    reason: "gest comercial",
    idempotencyKey: randomUUID(),
    actorLabel: ADMIN,
    actorUnlimited: true,
  });

const cancel = (h: Harness, orderId: string) =>
  cancelOrder(h.tx, orderId, {
    reason: "cerere client",
    actorLabel: ADMIN,
    now: NOW,
    acknowledgePaid: true,
  });

const withdraw = (h: Harness, voucherId: string, at = NOW) =>
  withdrawVoucher(refundDeps(h, at), { voucherId, actorLabel: ADMIN, actorId: "u_admin" });

const confirm = (h: Harness, refundId: string) =>
  confirmManualRefund(refundDeps(h), { refundId, reference: "ext", actorLabel: ADMIN });

const dispatches = (h: Harness, orderId: string) =>
  h.tx.emailDispatch.findMany({ where: { orderId }, orderBy: { template: "asc" } });

describe("crearea voucherului la plata confirmată", () => {
  it("înainte de plată nu există; după plată se creează o singură dată, cu valoarea plătită și termen de la confirmare", async () => {
    await scene(async (h, world) => {
      const made = await buy(h, world);
      expect((await run(h)).created).toBe(0);
      await pay(h, made.orderId);
      expect((await run(h)).created).toBe(1);
      expect((await run(h)).created).toBe(0);
      const voucher = (await bought(h, made.giftLineId))!;
      expect(voucher).toMatchObject({
        initialValueMinor: 20_000,
        balanceMinor: 20_000,
        status: "active",
        issuedToEmail: GIFT.recipientEmail,
        message: GIFT.message,
        purchasedOrderId: made.orderId,
      });
      // 365 de zile de la confirmare, până la sfârșitul zilei în fusul magazinului
      const days = (voucher.expiresAt.getTime() - NOW.getTime()) / DAY;
      expect(days).toBeGreaterThanOrEqual(365);
      expect(days).toBeLessThan(366);
      const order = await orderOf(h.tx, made.orderId);
      expect(order.fulfillmentStatus).toBe("fulfilled");
      expect(await h.tx.digitalEntitlement.count({ where: { orderId: made.orderId } })).toBe(0);
    });
  });

  it("emailurile se pun în coadă: destinatarului și cumpărătorului, fără cod în datele păstrate", async () => {
    await scene(async (h, world) => {
      const { orderId, voucher } = await paidAndIssued(h, world);
      const rows = await dispatches(h, orderId);
      const gift = rows.filter((r) => r.template === "voucher.received");
      expect(gift).toMatchObject([
        { recipient: GIFT.recipientEmail, data: { voucherId: voucher.id } },
      ]);
      expect(rows.filter((r) => r.template === "voucher.purchased")).toHaveLength(1);
      const stored = JSON.stringify(rows);
      expect(stored).not.toContain(voucher.code);
      const events = await h.tx.orderEvent.findMany({ where: { orderId } });
      const text = JSON.stringify(events);
      expect(text).not.toContain(voucher.code);
      expect(text).not.toContain(GIFT.recipientEmail);
      expect(text).not.toContain(GIFT.message);
    });
  });

  it("se creează și dacă voucherele au fost oprite după vânzare", async () => {
    await scene(async (h, world) => {
      const made = await buy(h, world);
      await pay(h, made.orderId);
      await enableVouchers(h.tx, { taxMode: null }, false);
      expect((await run(h)).created).toBe(1);
    });
  });

  it("comanda anulată înainte de job nu primește voucher", async () => {
    await scene(async (h, world) => {
      const made = await buy(h, world);
      await cancel(h, made.orderId);
      expect((await run(h)).created).toBe(0);
    });
  });

  it("un produs digital obișnuit plătit integral cu voucher primește acces", async () => {
    await scene(async (h, world) => {
      const { variantId } = await digitalProduct(h, 15_000);
      await addTo(world, [{ variantId }]);
      const spend = await makeVoucher(h.tx, 50_000);
      const preview = await h.checkout.preview({
        owner: world.owner,
        destination: null,
        paymentMethod: "voucher",
        voucherCode: spend.code,
      });
      const input = await digitalOnlyInput(world, {
        paymentMethod: "voucher",
        expectedTotalMinor: preview.totals!.totalMinor,
        voucher: { code: spend.code, expectedAmountMinor: 15_000 },
      });
      const placed = await h.checkout.place(world.owner, input);
      await force(h);
      expect(await h.tx.digitalEntitlement.count({ where: { orderId: placed.orderId } })).toBe(1);
      expect((await orderOf(h.tx, placed.orderId)).fulfillmentStatus).toBe("fulfilled");
    });
  });

  it("curs digital și voucher în aceeași comandă: acces doar pentru curs", async () => {
    await scene(async (h, world) => {
      const { variantId } = await digitalProduct(h, 15_000);
      const made = await paidAndIssued(h, world, { also: [variantId] });
      const granted = await h.tx.digitalEntitlement.findMany({ where: { orderId: made.orderId } });
      expect(granted).toHaveLength(1);
      expect(granted[0]!.orderLineId).not.toBe(made.giftLineId);
    });
  });
});

describe("banii unui voucher activ nu pot ieși de două ori", () => {
  /** Comandă cu voucher plătită, cu voucherul creat, dar încă neîncheiată (anularea e posibilă doar așa). */
  async function mixedUnfulfilled(h: Harness, world: World) {
    const { variantId } = await h.product({ price: 30_000 });
    await addGift(h, world.owner, 20_000);
    await addTo(world, [{ variantId }]);
    const query = { owner: world.owner, destination: destination(h) };
    const first = await h.checkout.preview({ ...query, paymentMethod: "bank_transfer" });
    const pickup = first.shipping!.offers.find((o) => o.kind === "pickup")!;
    const preview = await h.checkout.preview({
      ...query,
      offerCode: pickup.code,
      paymentMethod: "bank_transfer",
    });
    const input = await h.input(world.owner, {
      ...consent,
      paymentMethod: "bank_transfer",
      shippingOfferCode: pickup.code,
      expectedTotalMinor: preview.totals!.totalMinor,
    });
    const placed = await h.checkout.place(world.owner, input);
    await force(h);
    await pay(h, placed.orderId);
    await run(h);
    const line = await h.tx.orderLine.findFirstOrThrow({
      where: { orderId: placed.orderId, isGiftVoucher: true },
    });
    return { orderId: placed.orderId, giftLineId: line.id, voucher: (await bought(h, line.id))! };
  }

  it("anularea comenzii de cumpărare anulează și voucherul neatins; apoi banii se pot rambursa", async () => {
    await scene(async (h, world) => {
      const made = await mixedUnfulfilled(h, world);
      await cancel(h, made.orderId);
      expect(await voucherState(h.tx, made.voucher.id)).toEqual(["cancelled", 0]);
      const refund = await freeRefund(h, made.orderId, 50_000);
      expect(refund.refundId).toBeTruthy();
    });
  });

  it("anularea e refuzată dacă voucherul cumpărat a fost folosit, fără niciun efect", async () => {
    await scene(async (h, world) => {
      const made = await mixedUnfulfilled(h, world);
      await h.tx.voucherTransaction.create({
        data: {
          voucherId: made.voucher.id,
          type: "redeem",
          amountMinor: -100,
          orderId: "o_alta",
          idempotencyKey: `redeem:o_alta:${randomUUID()}`,
          createdAt: NOW,
        },
      });
      expect(await codeOf(cancel(h, made.orderId))).toBe("VOUCHER_PURCHASE_USED");
      expect(await voucherState(h.tx, made.voucher.id)).toEqual(["active", 19_900]);
      expect((await orderOf(h.tx, made.orderId)).status).toBe("confirmed");
    });
  });

  it("rambursarea liberă nu poate atinge banii voucherului activ, din niciun ecran; restul comenzii da", async () => {
    await scene(async (h, world) => {
      const made = await mixedUnfulfilled(h, world);
      expect(await codeOf(freeRefund(h, made.orderId, 30_001))).toBe("REFUND_VOUCHER_LIVE");
      const payment = await h.tx.payment.findFirstOrThrow({ where: { orderId: made.orderId } });
      const direct = requestRefund(refundDeps(h), {
        paymentId: payment.id,
        amountMinor: 30_001,
        reason: "din ecranul plăților",
        idempotencyKey: randomUUID(),
        actorLabel: ADMIN,
      });
      expect(await codeOf(direct)).toBe("REFUND_VOUCHER_LIVE");
      await freeRefund(h, made.orderId, 30_000);
      expect(await codeOf(freeRefund(h, made.orderId, 1))).toBe("REFUND_VOUCHER_LIVE");
      expect(await voucherState(h.tx, made.voucher.id)).toEqual(["active", 20_000]);
    });
  });

  it("banii sunt protejați și înainte ca jobul să fi creat voucherul", async () => {
    await scene(async (h, world) => {
      const made = await buy(h, world);
      await pay(h, made.orderId);
      expect(await codeOf(freeRefund(h, made.orderId, 1))).toBe("REFUND_VOUCHER_LIVE");
    });
  });
});

/** Facturarea SIMULATĂ pornită; întoarce funcția care golește coada, cu ceasul injectat. */
async function invoicing(h: Harness): Promise<() => Promise<void>> {
  await setSetting(h.tx, "invoicing.provider", "demo");
  const demo = new DemoInvoiceProvider({ env, now: () => NOW });
  const source: InvoiceProviderSource = { active: async () => "demo", provider: async () => demo };
  let clock = NOW.getTime() + 60_000;
  const service = new InvoiceService({
    db: h.tx as unknown as PrismaClient,
    source,
    now: () => new Date(clock),
  });
  return async () => {
    for (let round = 0; round < 3; round++) {
      await service.processDue();
      clock += 2 * 60_000;
    }
  };
}

const documents = (h: Harness, orderId: string) =>
  h.tx.invoice.findMany({
    where: { orderId, kind: { in: ["invoice", "storno"] } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { kind: true, status: true, totalMinor: true, taxMinor: true },
  });

describe("factura de vânzare a voucherului", () => {
  it("la confirmarea plății, o singură dată: «Voucher cadou 200 lei» cu TVA 34,71, fără puncte", async () => {
    await scene(async (h, world) => {
      const issueDue = await invoicing(h);
      const made = await buy(h, world);
      await issueDue();
      // la transfer bancar, înainte de plată există doar proforma
      expect(await documents(h, made.orderId)).toEqual([]);
      await pay(h, made.orderId);
      await pay(h, made.orderId);
      await run(h);
      await issueDue();
      await run(h);
      await issueDue();
      expect(await documents(h, made.orderId)).toEqual([
        { kind: "invoice", status: "issued", totalMinor: 20_000, taxMinor: 3_471 },
      ]);
      const order = await orderOf(h.tx, made.orderId);
      expect(order).toMatchObject({ loyaltyPointsUsed: 0, voucherAmountMinor: 0 });
      expect(order.loyaltyPointsToEarn ?? 0).toBe(0);
    });
  });

  it("retragerea unui voucher cumpărat singur: stornoul întregii facturi, la ban", async () => {
    await scene(async (h, world) => {
      const issueDue = await invoicing(h);
      const made = await paidAndIssued(h, world);
      await issueDue();
      const result = await withdraw(h, made.voucher.id);
      await confirm(h, result.refundId);
      await issueDue();
      expect(
        (await documents(h, made.orderId)).map((d) => [d.kind, d.status, d.totalMinor]),
      ).toEqual([
        ["invoice", "issued", 20_000],
        ["storno", "issued", 20_000],
      ]);
    });
  });
});

describe("retragerea în 14 zile", () => {
  it("comandă doar cu voucher: voucherul se anulează, banii întregi se întorc pe aceeași cale, o singură dată", async () => {
    await scene(async (h, world) => {
      const made = await paidAndIssued(h, world);
      const at = new Date(NOW.getTime() + 13 * DAY);
      const first = await withdraw(h, made.voucher.id, at);
      const again = await withdraw(h, made.voucher.id, at);
      expect(again.refundId).toBe(first.refundId);
      expect(first.amountMinor).toBe(20_000);
      expect(await voucherState(h.tx, made.voucher.id)).toEqual(["cancelled", 0]);
      const refunds = await h.tx.refund.findMany({ where: { orderId: made.orderId } });
      expect(refunds).toHaveLength(1);
      await confirm(h, first.refundId);
      expect((await orderOf(h.tx, made.orderId)).paymentStatus).toBe("refunded");
    });
  });

  it("voucher folosit, chiar parțial: retragerea e refuzată, cu explicație, fără niciun efect", async () => {
    await scene(async (h, world) => {
      const made = await paidAndIssued(h, world);
      await h.tx.voucherTransaction.create({
        data: {
          voucherId: made.voucher.id,
          type: "redeem",
          amountMinor: -1,
          orderId: "o_alta",
          idempotencyKey: `redeem:o_alta:${randomUUID()}`,
          createdAt: NOW,
        },
      });
      expect(await codeOf(withdraw(h, made.voucher.id))).toBe("VOUCHER_WITHDRAW_REFUSED");
      expect(await voucherState(h.tx, made.voucher.id)).toEqual(["active", 19_999]);
      expect(await h.tx.refund.count({ where: { orderId: made.orderId } })).toBe(0);
    });
  });

  it("după 14 zile e refuzată", async () => {
    await scene(async (h, world) => {
      const made = await paidAndIssued(h, world);
      const late = new Date(NOW.getTime() + 16 * DAY);
      expect(await codeOf(withdraw(h, made.voucher.id, late))).toBe("VOUCHER_WITHDRAW_REFUSED");
      expect(await voucherState(h.tx, made.voucher.id)).toEqual(["active", 20_000]);
    });
  });

  it("un voucher anulat de admin din alt motiv nu se rambursează prin retragere", async () => {
    await scene(async (h, world) => {
      const made = await paidAndIssued(h, world);
      await h.tx.voucherTransaction.create({
        data: {
          voucherId: made.voucher.id,
          type: "cancel",
          amountMinor: -20_000,
          reason: "fraudă",
          actorId: "u_admin",
          idempotencyKey: `cancel:${made.voucher.id}`,
          createdAt: NOW,
        },
      });
      expect(await codeOf(withdraw(h, made.voucher.id))).toBe("VOUCHER_WITHDRAW_REFUSED");
    });
  });

  it("comandă mixtă facturată: storno doar pe linia voucherului și rambursarea prețului lui", async () => {
    await scene(async (h, world) => {
      const issueDue = await invoicing(h);
      const { variantId } = await digitalProduct(h, 15_000);
      const made = await paidAndIssued(h, world, { also: [variantId] });
      await issueDue();
      const result = await withdraw(h, made.voucher.id);
      expect(result.amountMinor).toBe(20_000);
      const alerts = () => h.tx.adminNotification.count({ where: { kind: "invoice_failed" } });
      const alertsBefore = await alerts();
      await confirm(h, result.refundId);
      await issueDue();
      // banii retragerii au deja stornoul pe linia voucherului: niciun al doilea storno și nicio alertă
      expect(await alerts()).toBe(alertsBefore);
      const docs = await h.tx.invoice.findMany({
        where: { orderId: made.orderId, kind: "storno" },
        include: { lines: true },
      });
      expect(docs.map((d) => [d.status, d.totalMinor])).toEqual([["issued", 20_000]]);
      expect(docs[0]!.lines.map((l) => l.orderLineId)).toEqual([made.giftLineId]);
      const order = await orderOf(h.tx, made.orderId);
      expect(order.paymentStatus).toBe("partially_refunded");
      // accesul la curs rămâne
      expect(
        await h.tx.digitalEntitlement.count({ where: { orderId: made.orderId, revokedAt: null } }),
      ).toBe(1);
    });
  });
});

describe("expirarea și avertizarea", () => {
  it("avertizarea pleacă o singură dată, doar pentru sold rămas și destinatar cunoscut, în ultimele 30 de zile", async () => {
    await scene(async (h) => {
      const soon = await makeVoucher(h.tx, 20_000, { expiresInDays: 20, email: "a@exemplu.test" });
      const later = await makeVoucher(h.tx, 20_000, { expiresInDays: 60, email: "b@exemplu.test" });
      const nameless = await makeVoucher(h.tx, 20_000, { expiresInDays: 20 });
      const first = await warnExpiringVouchers(h.tx, { now: NOW });
      const again = await warnExpiringVouchers(h.tx, { now: NOW });
      expect(first.warned).toBeGreaterThanOrEqual(1);
      expect(again.warned).toBe(0);
      const rows = await h.tx.emailDispatch.findMany({ where: { template: "voucher.expiring" } });
      const warned = rows.map((r) => (r.data as { voucherId: string }).voucherId);
      expect(warned).toContain(soon.id);
      expect(warned).not.toContain(later.id);
      expect(warned).not.toContain(nameless.id);
      expect(JSON.stringify(rows)).not.toContain(soon.code);
    });
  });

  it("jobul de expirare scoate soldul o singură dată, după termen", async () => {
    await scene(async (h) => {
      const voucher = await makeVoucher(h.tx, 20_000, { expiresInDays: 20 });
      await expireDueVouchers(h.tx, { now: new Date(NOW.getTime() + 19 * DAY), ids: [voucher.id] });
      expect(await voucherState(h.tx, voucher.id)).toEqual(["active", 20_000]);
      const after = new Date(NOW.getTime() + 21 * DAY);
      await expireDueVouchers(h.tx, { now: after, ids: [voucher.id] });
      await expireDueVouchers(h.tx, { now: after, ids: [voucher.id] });
      expect(await voucherState(h.tx, voucher.id)).toEqual(["expired", 0]);
      expect(await h.tx.voucherTransaction.count({ where: { voucherId: voucher.id } })).toBe(2);
    });
  });
});
