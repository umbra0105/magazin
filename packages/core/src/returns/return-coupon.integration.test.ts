import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb, type PrismaClient } from "@ecom/db";
import { DemoInvoiceProvider } from "@ecom/integrations";
import type { AccountUser } from "../account/order-ownership";
import { InvoiceService, type InvoiceProviderSource } from "../invoicing/invoice-service";
import { readBalance } from "../loyalty/ledger";
import { earnBaseMinor } from "../loyalty/order-loyalty";
import { confirmBankTransferPayment } from "../orders/order-payments";
import { transitionOrder } from "../orders/order-service";
import type { OrderRefundDeps } from "../payments/order-refund";
import { confirmManualRefund } from "../payments/refund-service";
import { NOW, harness, orderOf, type Harness } from "../test-utils/checkout-fixtures";
import { addTo, destination, userWorld, type World } from "../test-utils/digital-checkout";
import { loyaltyWorld, setSetting } from "../test-utils/loyalty-fixtures";
import { enableVouchers, makeVoucher } from "../test-utils/voucher-fixtures";
import { approveReturn, inspectReturn, markReturnReceived, setReturnAwb } from "./return-admin";
import { initiateReturn } from "./return-customer";
import { buildRefundProposal, refundReturn } from "./return-refund";

/**
 * Factura, returul și rambursarea unei comenzi cu cupon (Faza 17a), pe Postgres real (tranzacție anulată, cu verificările de la
 * COMMIT forțate), cu facturarea SIMULATĂ pornită. Comanda de bază: linia A 2 × 50,00 lei, linia B 1 × 50,00 lei, curier,
 * transfer bancar confirmat și livrată. Clientul primește înapoi exact ce a plătit pentru bucățile returnate.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const DAY = 86_400_000;
const ADMIN = { label: "admin@test.ro" };
const env = { NODE_ENV: "development", ECOM_DEMO_PAYMENTS: "1" };

const force = async (h: Harness) => {
  await h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  await h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL DEFERRED");
};

interface Scene {
  h: Harness;
  world: World;
  issueDue: () => Promise<void>;
}

async function scene(fn: (s: Scene) => Promise<void>, options: { points?: number } = {}) {
  await harness(async (h) => {
    const world =
      options.points === undefined ? await userWorld(h) : await loyaltyWorld(h, options.points);
    await setSetting(h.tx, "invoicing.provider", "demo");
    const demo = new DemoInvoiceProvider({ env, now: () => NOW });
    const source: InvoiceProviderSource = {
      active: async () => "demo",
      provider: async () => demo,
    };
    let clock = NOW.getTime() + 60_000;
    const service = new InvoiceService({
      db: h.tx as unknown as PrismaClient,
      source,
      now: () => new Date(clock),
    });
    const issueDue = async () => {
      for (let round = 0; round < 3; round += 1) {
        await service.processDue();
        clock += 2 * 60_000;
      }
    };
    await fn({ h, world, issueDue });
    await force(h);
  });
}

const coupon = (h: Harness, over: Record<string, unknown> = {}) =>
  h.tx.discount.create({
    data: {
      code: `T${randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`,
      name: "Probă",
      type: "percent",
      percentBps: 1_000,
      ...over,
    },
  });
const fixed = (h: Harness, amountMinor: number) =>
  coupon(h, { type: "fixed", percentBps: null, amountMinor });

interface Placed {
  orderId: string;
  user: AccountUser;
  a: string;
  b: string;
  /** Ce a plătit clientul pe produse. */
  paidProductsMinor: number;
}

async function delivered(
  s: Scene,
  code: string,
  options: { points?: number; voucherMinor?: number } = {},
): Promise<Placed> {
  const { h, world } = s;
  const a = await h.product({ price: 5_000 });
  const b = await h.product({ price: 5_000 });
  await addTo(world, [{ variantId: a.variantId, quantity: "2" }, { variantId: b.variantId }]);
  expect((await h.cart.applyDiscount(world.owner, code)).refusal).toBeNull();
  let voucher: { code: string } | null = null;
  if (options.voucherMinor) {
    await enableVouchers(h.tx);
    voucher = await makeVoucher(h.tx, options.voucherMinor);
  }
  const base = {
    owner: world.owner,
    destination: destination(h),
    paymentMethod: "bank_transfer" as const,
  };
  const first = await h.checkout.preview(base);
  const offer = first.shipping!.offers.find((o) => o.kind !== "pickup")!;
  const preview = await h.checkout.preview({
    ...base,
    offerCode: offer.code,
    ...(options.points ? { loyaltyPoints: options.points } : {}),
    ...(voucher ? { voucherCode: voucher.code } : {}),
  });
  const placed = await h.checkout.place(
    world.owner,
    await h.input(world.owner, {
      paymentMethod: "bank_transfer",
      shippingOfferCode: offer.code,
      expectedTotalMinor: preview.totals!.totalMinor,
      expectedCouponMinor: preview.coupon!.discountMinor,
      ...(options.points ? { loyaltyPoints: options.points } : {}),
      ...(voucher
        ? {
            voucher: {
              code: voucher.code,
              expectedAmountMinor: preview.voucher!.applied!.amountMinor,
            },
          }
        : {}),
    }),
  );
  await force(h);
  await confirmBankTransferPayment(h.tx, placed.orderId, { now: NOW });
  await s.issueDue();
  for (const [fulfillmentStatus, type] of [
    ["fulfilled", "fulfillment.step"],
    ["in_transit", "order.shipped"],
    ["delivered", "order.delivered"],
  ] as const) {
    await transitionOrder(
      h.tx,
      placed.orderId,
      { fulfillmentStatus },
      { type, message: "livrare de test" },
      NOW,
    );
  }
  await h.tx.orderEvent.updateMany({
    where: { orderId: placed.orderId, type: "order.delivered" },
    data: { createdAt: new Date(NOW.getTime() - DAY) },
  });
  const order = await orderOf(h.tx, placed.orderId);
  const user = await h.tx.user.create({
    data: {
      id: `u_${randomUUID().slice(0, 12)}`,
      name: "Client",
      email: order.email,
      emailVerified: true,
    },
  });
  const line = (sku: string) => order.lines.find((l) => l.sku === sku)!.id;
  return {
    orderId: placed.orderId,
    user: { id: user.id, email: user.email, emailVerified: true },
    a: line(a.sku),
    b: line(b.sku),
    // voucherul acoperă și o parte din transport: pe produse contează doar părțile de pe linii
    paidProductsMinor:
      order.subtotalMinor -
      order.discountMinor -
      (order.voucherAmountMinor - order.voucherShippingMinor),
  };
}

const refundDeps = (h: Harness): OrderRefundDeps => ({
  db: h.tx,
  getProvider: async () => null,
  now: () => NOW,
  readLimitMinor: async () => null,
});

async function inspected(s: Scene, p: Placed, items: Array<[string, string]>) {
  const { h } = s;
  const created = await initiateReturn(
    h.tx,
    p.user,
    {
      orderId: p.orderId,
      clientKey: randomUUID(),
      items: items.map(([orderLineId, quantity]) => ({
        orderLineId,
        quantity,
        reasonCode: "changed_mind",
      })),
    },
    NOW,
  );
  await approveReturn(h.tx, created.returnId, ADMIN, NOW);
  await setReturnAwb(h.tx, created.returnId, ADMIN, { carrier: "Curier", awb: "AWB1" }, NOW);
  await markReturnReceived(h.tx, created.returnId, ADMIN, NOW);
  const rows = await h.tx.returnItem.findMany({ where: { returnId: created.returnId } });
  await inspectReturn(
    h.tx,
    created.returnId,
    ADMIN,
    rows.map((row) => ({
      returnItemId: row.id,
      acceptedQuantity: String(Number(row.requestedQty) / 10_000),
      condition: "as_new",
      resellable: true,
    })),
    NOW,
  );
  return created.returnId;
}

async function refundAndConfirm(s: Scene, returnId: string) {
  const { h } = s;
  const result = await refundReturn(refundDeps(h), {
    returnId,
    actorLabel: ADMIN.label,
    actorUnlimited: true,
  });
  if (result.refundId) {
    await confirmManualRefund(refundDeps(h), {
      refundId: result.refundId,
      reference: "ext-1",
      actorLabel: ADMIN.label,
    });
  }
  await force(h);
  return result;
}

async function documents(s: Scene, orderId: string) {
  await s.issueDue();
  const docs = await s.h.tx.invoice.findMany({
    where: { orderId, kind: { in: ["invoice", "storno"] }, status: { not: "skipped" } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { lines: { orderBy: { position: "asc" } } },
  });
  return {
    invoice: docs.find((d) => d.kind === "invoice")!,
    stornos: docs.filter((d) => d.kind === "storno"),
  };
}

const usageStatus = async (h: Harness, orderId: string) =>
  (await h.tx.discountUsage.findUniqueOrThrow({ where: { orderId } })).status;

describe("factura unei comenzi cu cupon", () => {
  it("are pe fiecare produs rândul de reducere numit «Reducere cupon», iar totalul e al comenzii", async () => {
    await scene(async (s) => {
      const p = await delivered(s, (await coupon(s.h)).code);
      const { invoice } = await documents(s, p.orderId);
      const order = await orderOf(s.h.tx, p.orderId);
      expect([invoice.status, invoice.totalMinor, invoice.taxMinor]).toEqual([
        "issued",
        order.totalMinor,
        order.taxMinor,
      ]);
      const cuts = invoice.lines.filter((l) => l.kind === "discount");
      expect(cuts.map((l) => l.lineTotalMinor).sort((x, y) => x - y)).toEqual([500, 1_000]);
      expect(cuts.every((l) => l.title.startsWith("Reducere cupon: "))).toBe(true);
    });
  });
});

describe("returul unei comenzi cu cupon", () => {
  it("procent, parțial apoi total: se întoarce exact ce s-a plătit, iar utilizarea rămâne consumată", async () => {
    await scene(async (s) => {
      const p = await delivered(s, (await coupon(s.h)).code);
      expect(p.paidProductsMinor).toBe(13_500);
      const first = await inspected(s, p, [[p.a, "1"]]);
      // o bucată din A: 50,00 − 5,00 (partea ei din cupon)
      expect((await refundAndConfirm(s, first)).amountMinor).toBe(4_500);
      const second = await inspected(s, p, [
        [p.a, "1"],
        [p.b, "1"],
      ]);
      expect((await refundAndConfirm(s, second)).amountMinor).toBe(9_000);
      const { stornos } = await documents(s, p.orderId);
      expect(stornos.map((d) => d.totalMinor)).toEqual([4_500, 9_000]);
      expect(await usageStatus(s.h, p.orderId)).toBe("active");
    });
  });

  it("sumă fixă care nu se împarte exact: trei retururi succesive dau la ban cât s-a plătit", async () => {
    await scene(async (s) => {
      const p = await delivered(s, (await fixed(s.h, 1_000)).code);
      const amounts = [];
      for (const line of [p.a, p.a, p.b]) {
        const id = await inspected(s, p, [[line, "1"]]);
        amounts.push((await refundAndConfirm(s, id)).amountMinor);
      }
      expect(amounts.reduce((x, y) => x + y, 0)).toBe(p.paidProductsMinor);
      expect(p.paidProductsMinor).toBe(14_000);
      const { invoice, stornos } = await documents(s, p.orderId);
      expect(stornos.reduce((sum, d) => sum + d.totalMinor, 0)).toBe(
        invoice.totalMinor - (await orderOf(s.h.tx, p.orderId)).shippingMinor,
      );
    });
  });

  it("cupon și puncte: banii întorși plus punctele întoarse acoperă bucățile returnate", async () => {
    await scene(
      async (s) => {
        // 10% cupon (15,00), apoi 45 de puncte = 45,00 lei peste ce a rămas
        const p = await delivered(s, (await coupon(s.h)).code, { points: 45 });
        const order = await orderOf(s.h.tx, p.orderId);
        expect(order.discountMinor).toBe(1_500 + 4_500);
        const { invoice } = await documents(s, p.orderId);
        expect(invoice.status).toBe("issued");
        const cuts = invoice.lines.filter((l) => l.kind === "discount");
        expect(cuts).toHaveLength(2);
        expect(cuts.every((l) => l.title.startsWith("Reducere cupon și puncte: "))).toBe(true);

        const first = await inspected(s, p, [[p.a, "1"]]);
        const proposal = await buildRefundProposal(s.h.tx, first);
        // o bucată din A: 50,00 − 5,00 cupon − 15,00 puncte (jumătate din cele 30,00 ale liniei)
        expect(proposal).toMatchObject({ productsMinor: 3_000, loyaltyDiscountMinor: 1_500 });
        await refundAndConfirm(s, first);
        const second = await inspected(s, p, [
          [p.a, "1"],
          [p.b, "1"],
        ]);
        expect((await refundAndConfirm(s, second)).amountMinor).toBe(p.paidProductsMinor - 3_000);
        expect(await readBalance(s.h.tx, s.world.userId)).toBe(500);
      },
      { points: 500 },
    );
  });

  it("cupon și voucher cadou: banii și voucherul întorc fiecare partea lor", async () => {
    await scene(async (s) => {
      const p = await delivered(s, (await coupon(s.h)).code, { voucherMinor: 6_000 });
      const order = await orderOf(s.h.tx, p.orderId);
      const onLines = order.voucherAmountMinor - order.voucherShippingMinor;
      expect(onLines).toBeGreaterThan(0);
      expect(p.paidProductsMinor).toBe(13_500 - onLines);
      const money = [];
      const back = [];
      for (const line of [p.a, p.a, p.b]) {
        const id = await inspected(s, p, [[line, "1"]]);
        money.push((await refundAndConfirm(s, id)).amountMinor);
        back.push((await s.h.tx.returnRequest.findUniqueOrThrow({ where: { id } })).voucherMinor);
      }
      expect(money.reduce((x, y) => x + y, 0)).toBe(13_500 - onLines);
      expect(back.reduce((x, y) => x + y, 0)).toBe(onLines);
    });
  });

  it("o linie acoperită integral de cupon se poate returna: se închide fără bani", async () => {
    await scene(async (s) => {
      // cuponul acoperă toate produsele; minimul de plată îl face transportul
      const p = await delivered(s, (await fixed(s.h, 15_000)).code);
      const order = await orderOf(s.h.tx, p.orderId);
      expect([p.paidProductsMinor, order.totalMinor]).toEqual([0, order.shippingMinor]);
      const id = await inspected(s, p, [[p.b, "1"]]);
      const result = await refundAndConfirm(s, id);
      expect([result.refundId, result.amountMinor]).toEqual([null, 0]);
      expect((await s.h.tx.returnRequest.findUniqueOrThrow({ where: { id } })).status).toBe(
        "refunded",
      );
    });
  });

  it("punctele se acumulează pe banii plătiți, după cupon", async () => {
    await scene(
      async (s) => {
        const p = await delivered(s, (await coupon(s.h)).code);
        const order = await orderOf(s.h.tx, p.orderId);
        // 135,00 lei plătiți, 1 punct la 100,00 lei
        expect(order.loyaltyPointsToEarn).toBe(1);
        expect(await earnBaseMinor(s.h.tx, p.orderId)).toBe(13_500);
        const id = await inspected(s, p, [[p.b, "1"]]);
        await refundAndConfirm(s, id);
        expect(await earnBaseMinor(s.h.tx, p.orderId)).toBe(9_000);
      },
      { points: 0 },
    );
  });
});
