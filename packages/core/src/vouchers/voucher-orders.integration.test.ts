import { createHash, randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { cancelOrder } from "../orders/order-actions";
import { expireDueTransferOrders } from "../orders/order-payments";
import { markBankTransferPaid } from "../orders/order-payments-admin";
import { addOrderEvent } from "../orders/order-service";
import { CardPaymentService, expireDueCardOrders } from "../payments/card-payment-service";
import { requestOrderRefund, type OrderRefundDeps } from "../payments/order-refund";
import { processPaymentEvent } from "../payments/payment-processor";
import { confirmManualRefund } from "../payments/refund-service";
import { NOW, codeOf, harness, orderOf, type Harness } from "../test-utils/checkout-fixtures";
import { addTo, destination, userWorld, type World } from "../test-utils/digital-checkout";
import { enableVouchers, makeVoucher, voucherState } from "../test-utils/voucher-fixtures";
import { heldForOrder, redeemVoucher, verifyVoucherBalances } from "./voucher-ledger";
import { releaseExpiredCardVoucherHolds } from "./voucher-card-holds";

/**
 * Voucherul pe durata vieții comenzii (Faza 15c): rezervarea urmează rezervarea cardului (eliberare la eșec, abandon și
 * expirare, reluare la reîncercare), anularea și rambursarea întregii sume în bani întorc voucherul o singură dată, iar o
 * plată sosită când soldul nu mai ajunge anulează comanda și rambursează automat cardul. Pe Postgres real, în tranzacție
 * anulată cu verificările de la COMMIT forțate; ceasul e injectat.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const DAY = 86_400_000;
const MINUTE = 60_000;
const DEMO_CARD = { code: "demo", mode: "demo" } as const;
const ADMIN = "admin@test.ro";

const force = async (h: Harness) => {
  await h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  await h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL DEFERRED");
};

interface Scene {
  h: Harness;
  world: World;
  voucher: { id: string; code: string };
  orderId: string;
  total: number;
  cash: number;
}

interface Options {
  method?: "card" | "bank_transfer" | "voucher";
  voucherValue?: number;
  price?: number;
}

/** O comandă cu ridicare personală (fără transport), plătită parțial sau integral cu un voucher. */
async function placed<T>(options: Options, fn: (s: Scene) => Promise<T>): Promise<T> {
  return harness(
    async (h) => {
      await enableVouchers(h.tx);
      const world = await userWorld(h);
      const { variantId } = await h.product({ price: options.price ?? 32_000 });
      await addTo(world, [{ variantId }]);
      const voucher = await makeVoucher(h.tx, options.voucherValue ?? 20_000);
      const method = options.method ?? "card";
      const base = {
        owner: world.owner,
        destination: destination(h),
        paymentMethod: method,
        voucherCode: voucher.code,
      };
      const first = await h.checkout.preview(base);
      const pickup = first.shipping!.offers.find((o) => o.kind === "pickup")!;
      const preview = await h.checkout.preview({ ...base, offerCode: pickup.code });
      const amount = preview.voucher!.applied!.amountMinor;
      const input = await h.input(world.owner, {
        paymentMethod: method,
        shippingOfferCode: pickup.code,
        expectedTotalMinor: preview.totals!.totalMinor,
        voucher: { code: voucher.code, expectedAmountMinor: amount },
      });
      const result = await h.checkout.place(world.owner, input);
      await force(h);
      const total = preview.totals!.totalMinor;
      const out = await fn({
        h,
        world,
        voucher,
        orderId: result.orderId,
        total,
        cash: total - amount,
      });
      await force(h);
      const wrong = (await verifyVoucherBalances(h.tx)).filter((r) => r.voucherId === voucher.id);
      expect(wrong).toEqual([]);
      return out;
    },
    { settings: { cardProvider: DEMO_CARD } },
  );
}

const ledger = async (s: Scene) =>
  (
    await s.h.tx.voucherTransaction.findMany({
      where: { voucherId: s.voucher.id },
      orderBy: { seq: "asc" },
    })
  ).map((row) => `${row.type}:${row.amountMinor}`);

const state = (s: Scene) => voucherState(s.h.tx, s.voucher.id);

async function notify(s: Scene, outcome: "paid" | "failed", at = NOW, paymentId?: string) {
  const payment = paymentId
    ? await s.h.tx.payment.findUniqueOrThrow({ where: { id: paymentId } })
    : await s.h.tx.payment.findFirstOrThrow({
        where: { orderId: s.orderId },
        orderBy: { attemptNo: "desc" },
      });
  const event = await s.h.tx.paymentWebhookEvent.create({
    data: {
      provider: "demo",
      eventId: randomUUID(),
      status: "received",
      bodyHash: createHash("sha256").update(randomUUID()).digest("hex"),
      normalized: {
        paymentRef: payment.id,
        providerRef: `demo-${payment.id}`,
        outcome,
        rawStatus: outcome,
        amountMinor: payment.amountMinor,
        currency: "RON",
        cardLast4: null,
      },
      receivedAt: at,
    },
  });
  await processPaymentEvent({ db: s.h.tx, getProvider: async () => null, now: () => at }, event.id);
  await force(s.h);
}

const cardService = (s: Scene, at = NOW) =>
  new CardPaymentService({
    db: s.h.tx,
    getProvider: async () => null,
    now: () => at,
    returnUrl: () => "https://magazin.test/retur",
    notifyUrl: () => "https://magazin.test/notificare",
    readSettings: async () => ({
      reservationMinutes: 15,
      transferReservationWorkdays: 3,
      timeZone: "Europe/Bucharest",
      nonWorkingDates: [],
      cardRetryHours: 24,
      cardProvider: DEMO_CARD,
    }),
  });

async function retry(s: Scene, at = NOW) {
  const service = cardService(s, at);
  const { token } = await service.issueRetryToken(s.orderId);
  return service.startRetry(token);
}

const refundDeps = (s: Scene, at = NOW): OrderRefundDeps => ({
  db: s.h.tx,
  getProvider: async () => null,
  now: () => at,
  readLimitMinor: async () => null,
});

/** Rambursare de sumă liberă din ecranul comenzii, confirmată manual. */
async function refund(s: Scene, amountMinor: number, at = NOW) {
  const result = await requestOrderRefund(refundDeps(s, at), {
    orderId: s.orderId,
    amountMinor,
    reason: "gest comercial",
    idempotencyKey: randomUUID(),
    actorLabel: ADMIN,
    actorUnlimited: true,
  });
  await confirmManualRefund(refundDeps(s, at), {
    refundId: result.refundId,
    reference: "ext",
    actorLabel: ADMIN,
  });
  await force(s.h);
  return result.refundId;
}

const cancel = (s: Scene, acknowledgePaid = false) =>
  cancelOrder(s.h.tx, s.orderId, {
    reason: "cerere client",
    actorLabel: ADMIN,
    now: NOW,
    acknowledgePaid,
  });

const eventTypes = async (s: Scene) => (await orderOf(s.h.tx, s.orderId)).events.map((e) => e.type);

describe("comandă neplătită: rezervarea de voucher se întoarce, o singură dată", () => {
  it("anulare de admin (transfer): soldul revine; a doua anulare nu adaugă nimic", async () => {
    await placed({ method: "bank_transfer" }, async (s) => {
      expect(await state(s)).toEqual(["used", 0]);
      await cancel(s);
      await cancel(s);
      expect(await state(s)).toEqual(["active", 20_000]);
      expect(await ledger(s)).toEqual(["issue:20000", "redeem:-20000", "release:20000"]);
    });
  });

  it("transfer bancar neplătit la termen: anulare automată, soldul revine", async () => {
    await placed({ method: "bank_transfer" }, async (s) => {
      await expireDueTransferOrders(s.h.tx, { now: new Date(NOW.getTime() + 30 * DAY) });
      await expireDueTransferOrders(s.h.tx, { now: new Date(NOW.getTime() + 30 * DAY) });
      expect(await state(s)).toEqual(["active", 20_000]);
      expect(await ledger(s)).toEqual(["issue:20000", "redeem:-20000", "release:20000"]);
    });
  });

  it("transfer confirmat de admin cu suma de plată (total minus voucher): fără diferență", async () => {
    await placed({ method: "bank_transfer" }, async (s) => {
      expect(s.cash).toBe(12_000);
      const result = await markBankTransferPaid(s.h.tx, s.orderId, {
        amountMinor: 12_000,
        reference: "OP-1",
        actorLabel: ADMIN,
        now: NOW,
      });
      expect(result).toMatchObject({ differenceMinor: 0 });
      const order = await orderOf(s.h.tx, s.orderId);
      expect(order).toMatchObject({ paymentStatus: "paid", status: "confirmed" });
      expect(order.payments).toMatchObject([{ status: "paid", attentionReason: null }]);
      expect(await state(s)).toEqual(["used", 0]);
    });
  });

  it("card refuzat: se eliberează; reîncercarea îl ia din nou, iar plata e restul", async () => {
    await placed({}, async (s) => {
      await notify(s, "failed");
      expect(await state(s)).toEqual(["active", 20_000]);
      const again = await retry(s);
      await force(s.h);
      expect(await state(s)).toEqual(["used", 0]);
      expect(
        (await s.h.tx.payment.findUniqueOrThrow({ where: { id: again.paymentId } })).amountMinor,
      ).toBe(12_000);
      await notify(s, "paid");
      expect(await orderOf(s.h.tx, s.orderId)).toMatchObject({ paymentStatus: "paid" });
      expect(await ledger(s)).toEqual([
        "issue:20000",
        "redeem:-20000",
        "release:20000",
        "redeem:-20000",
      ]);
    });
  });

  it("reîncercare când soldul a fost folosit între timp: refuzată, fără nicio schimbare", async () => {
    await placed({}, async (s) => {
      await notify(s, "failed");
      await redeemVoucher(s.h.tx, {
        voucherId: s.voucher.id,
        orderId: "o_alta",
        amountMinor: 5_000,
        now: NOW,
      });
      expect(await codeOf(retry(s))).toBe("PAYMENT_RETRY_VOUCHER");
      expect(await state(s)).toEqual(["active", 15_000]);
      expect(await heldForOrder(s.h.tx, s.orderId)).toBe(0);
      const order = await orderOf(s.h.tx, s.orderId);
      expect(order.payments).toHaveLength(1);
      expect(order.stockReservations.filter((r) => r.status === "active")).toEqual([]);
    });
  });

  it("inițierea eșuată la procesator eliberează voucherul", async () => {
    await placed({}, async (s) => {
      const payment = await s.h.tx.payment.findFirstOrThrow({ where: { orderId: s.orderId } });
      await cardService(s).initiate(payment.id);
      expect(await state(s)).toEqual(["active", 20_000]);
    });
  });

  it("rezervarea cardului expirată (15 minute): jobul eliberează voucherul o singură dată", async () => {
    await placed({}, async (s) => {
      const early = await releaseExpiredCardVoucherHolds(s.h.tx, {
        now: new Date(NOW.getTime() + 14 * MINUTE),
      });
      expect(early.released).toBe(0);
      expect(await state(s)).toEqual(["used", 0]);
      const late = new Date(NOW.getTime() + 16 * MINUTE);
      await releaseExpiredCardVoucherHolds(s.h.tx, { now: late });
      await releaseExpiredCardVoucherHolds(s.h.tx, { now: late });
      expect(await state(s)).toEqual(["active", 20_000]);
      expect(await ledger(s)).toEqual(["issue:20000", "redeem:-20000", "release:20000"]);
      expect(await orderOf(s.h.tx, s.orderId)).toMatchObject({ status: "pending" });
    });
  });

  it("card abandonat, anulat la sfârșitul ferestrei: o singură eliberare", async () => {
    await placed({}, async (s) => {
      await releaseExpiredCardVoucherHolds(s.h.tx, { now: new Date(NOW.getTime() + 20 * MINUTE) });
      await expireDueCardOrders(s.h.tx, { now: new Date(NOW.getTime() + 2 * DAY) });
      expect(await state(s)).toEqual(["active", 20_000]);
      expect(await ledger(s)).toEqual(["issue:20000", "redeem:-20000", "release:20000"]);
    });
  });
});

describe("plata cu cardul sosită târziu", () => {
  const late = new Date(NOW.getTime() + 20 * MINUTE);

  it("soldul încă ajunge: voucherul se ia din nou și comanda se confirmă", async () => {
    await placed({}, async (s) => {
      await releaseExpiredCardVoucherHolds(s.h.tx, { now: late });
      await notify(s, "paid", late);
      expect(await orderOf(s.h.tx, s.orderId)).toMatchObject({
        status: "confirmed",
        paymentStatus: "paid",
      });
      expect(await state(s)).toEqual(["used", 0]);
      expect(await heldForOrder(s.h.tx, s.orderId)).toBe(20_000);
    });
  });

  it("soldul nu mai ajunge: comanda se anulează, iar cardul se rambursează automat prin mecanismul existent", async () => {
    await placed({}, async (s) => {
      await releaseExpiredCardVoucherHolds(s.h.tx, { now: late });
      await redeemVoucher(s.h.tx, {
        voucherId: s.voucher.id,
        orderId: "o_alta",
        amountMinor: 20_000,
        now: late,
      });
      await notify(s, "paid", late);
      const order = await orderOf(s.h.tx, s.orderId);
      expect(order).toMatchObject({ status: "cancelled", paymentStatus: "paid" });
      expect(order.events.map((e) => e.type)).toContain("payment.voucher_lost");
      expect(order.stockReservations.filter((r) => r.status === "active")).toEqual([]);
      expect(order.stockCommitments.filter((c) => c.status === "open")).toEqual([]);
      const refunds = await s.h.tx.refund.findMany({ where: { orderId: s.orderId } });
      expect(refunds).toMatchObject([
        { kind: "auto_late_payment", amountMinor: 12_000, actorLabel: "sistem" },
      ]);
      // fără furnizor configurat rambursarea rămâne vizibilă, de făcut manual
      expect(refunds[0]!.status).toBe("manual_required");
      expect(order.payments[0]!.attentionReason).not.toBeNull();
      // voucherul folosit de cealaltă comandă nu e atins
      expect(await state(s)).toEqual(["used", 0]);
      expect(await heldForOrder(s.h.tx, "o_alta")).toBe(20_000);
    });
  });
});

describe("rambursarea din ecranul plăților (clientul nu primește niciodată înapoi mai mult decât a plătit)", () => {
  const paid = async (s: Scene) => notify(s, "paid");

  it("exemplul: voucher 200,00 + card 120,00, rambursare 120,00 → 120,00 pe card și 200,00 pe voucher", async () => {
    await placed({}, async (s) => {
      await paid(s);
      expect([s.total, s.cash]).toEqual([32_000, 12_000]);
      await refund(s, 12_000);
      const order = await orderOf(s.h.tx, s.orderId);
      expect(order.paymentStatus).toBe("refunded");
      expect(order.payments[0]).toMatchObject({ refundCommittedMinor: 12_000 });
      expect(await state(s)).toEqual(["active", 20_000]);
      expect(await ledger(s)).toEqual(["issue:20000", "redeem:-20000", "refund:20000"]);
      expect(await eventTypes(s)).toContain("voucher.restored");
    });
  });

  it("rambursarea parțială merge doar pe card; la a doua, care completează cardul, voucherul revine integral", async () => {
    await placed({}, async (s) => {
      await paid(s);
      await refund(s, 5_000);
      expect(await state(s)).toEqual(["used", 0]);
      expect(await ledger(s)).toEqual(["issue:20000", "redeem:-20000"]);
      await refund(s, 7_000);
      expect(await state(s)).toEqual(["active", 20_000]);
      // în total: 120,00 pe card și 200,00 pe voucher, exact cât a plătit
      const refunds = await s.h.tx.refund.aggregate({
        where: { orderId: s.orderId, status: "confirmed" },
        _sum: { amountMinor: true },
      });
      expect(refunds._sum.amountMinor).toBe(12_000);
    });
  });

  it("voucher expirat între timp: la card rambursat integral valoarea nu se restituie, iar cazul se vede", async () => {
    await placed({}, async (s) => {
      await paid(s);
      await refund(s, 12_000, new Date(NOW.getTime() + 400 * DAY));
      expect(await state(s)).toEqual(["expired", 0]);
      expect(await eventTypes(s)).toContain("voucher.forfeited");
    });
  });
});

describe("anularea și întoarcerea unei comenzi plătite", () => {
  it("anulare de admin a unei comenzi plătite cu card: voucherul revine acum; cardul rambursat apoi nu mai întoarce nimic", async () => {
    await placed({}, async (s) => {
      await notify(s, "paid");
      await cancel(s, true);
      expect(await state(s)).toEqual(["active", 20_000]);
      await refund(s, 12_000);
      expect(await state(s)).toEqual(["active", 20_000]);
      expect(await ledger(s)).toEqual(["issue:20000", "redeem:-20000", "refund:20000"]);
    });
  });

  it("comandă plătită integral cu voucher: anularea cere confirmarea și întoarce tot, o singură dată", async () => {
    await placed({ method: "voucher", voucherValue: 50_000 }, async (s) => {
      expect(await state(s)).toEqual(["active", 18_000]);
      expect(await codeOf(cancel(s))).toBe("ORDER_CANCEL_PAID_NEEDS_DECISION");
      const result = await cancel(s, true);
      expect(result.needsRefund).toBe(false);
      await cancel(s, true);
      expect(await state(s)).toEqual(["active", 50_000]);
    });
  });

  it("colet întors la expeditor: voucherul revine", async () => {
    await placed({ method: "voucher", voucherValue: 50_000 }, async (s) => {
      await addOrderEvent(s.h.tx, s.orderId, {
        type: "order.returned_to_sender",
        message: "colet întors",
      });
      await addOrderEvent(s.h.tx, s.orderId, {
        type: "order.returned_to_sender",
        message: "colet întors, din nou",
      });
      expect(await state(s)).toEqual(["active", 50_000]);
    });
  });

  it("jurnalul comenzii și evenimentele nu conțin codul voucherului", async () => {
    await placed({}, async (s) => {
      await notify(s, "failed");
      await retry(s);
      await notify(s, "paid");
      await refund(s, 12_000);
      const events = await s.h.tx.orderEvent.findMany({ where: { orderId: s.orderId } });
      const text = JSON.stringify(events);
      expect(text).not.toContain(s.voucher.code);
      expect(text).not.toContain(s.voucher.code.slice(-8));
    });
  });
});
