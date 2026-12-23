import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb, type PrismaClient } from "@ecom/db";
import { DemoInvoiceProvider } from "@ecom/integrations";
import type { InvoiceRequest } from "@ecom/shared";
import { getAccountOrder } from "../account/account-orders";
import type { AccountUser } from "../account/order-ownership";
import { getAdminOrderDetail, type AdminOrderViewer } from "../orders/admin-order-read";
import { getAdminReturn } from "../returns/return-read";
import { listUninvoicedOrders } from "../invoicing/invoice-read";
import { InvoiceService, type InvoiceProviderSource } from "../invoicing/invoice-service";
import { pendingPoints, syncOrderLoyalty } from "../loyalty/order-loyalty";
import { confirmBankTransferPayment } from "../orders/order-payments";
import { LOYALTY_PORTS, transitionOrder } from "../orders/order-service";
import { requestOrderRefund, type OrderRefundDeps } from "../payments/order-refund";
import { confirmManualRefund } from "../payments/refund-service";
import {
  approveReturn,
  inspectReturn,
  markReturnReceived,
  setReturnAwb,
} from "../returns/return-admin";
import { initiateReturn } from "../returns/return-customer";
import { refundReturn } from "../returns/return-refund";
import { NOW, codeOf, harness, orderOf, type Harness } from "../test-utils/checkout-fixtures";
import { addTo, destination, type World } from "../test-utils/digital-checkout";
import { loyaltyWorld, setSetting } from "../test-utils/loyalty-fixtures";
import { enableVouchers, makeVoucher, voucherState } from "../test-utils/voucher-fixtures";
import { verifyVoucherBalances } from "./voucher-ledger";

/**
 * Factura, stornourile și returul unei comenzi plătite cu voucher cadou (Faza 15c), pe Postgres real (tranzacție anulată, cu
 * verificările de la COMMIT forțate), cu facturarea SIMULATĂ pornită. Voucherul apare pe factură ca linie NEGATIVĂ pe fiecare
 * rând acoperit, cu TVA-ul extras din ea; la retur partea de voucher revine proporțional, la ban, pe același voucher.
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
  service: InvoiceService;
  requests: InvoiceRequest[];
  advance: (milliseconds: number) => void;
}

async function issueDue(s: Scene) {
  for (let round = 0; round < 3; round++) {
    await s.service.processDue();
    s.advance(2 * 60_000);
  }
}

async function scene(fn: (s: Scene) => Promise<void>) {
  await harness(async (h) => {
    const world = await loyaltyWorld(h, 0);
    await enableVouchers(h.tx);
    await setSetting(h.tx, "invoicing.provider", "demo");
    const demo = new DemoInvoiceProvider({ env, now: () => NOW });
    const requests: InvoiceRequest[] = [];
    const issue = demo.issueInvoice.bind(demo);
    demo.issueInvoice = async (request) => {
      requests.push(request);
      return issue(request);
    };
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
    const advance = (milliseconds: number) => {
      clock += milliseconds;
    };
    await fn({ h, world, service, requests, advance });
    await force(h);
    expect(await verifyVoucherBalances(h.tx)).toEqual([]);
  });
}

async function deliver(h: Harness, orderId: string) {
  for (const [fulfillmentStatus, type] of [
    ["fulfilled", "fulfillment.step"],
    ["in_transit", "order.shipped"],
    ["delivered", "order.delivered"],
  ] as const) {
    await transitionOrder(
      h.tx,
      orderId,
      { fulfillmentStatus },
      { type, message: "livrare de test" },
      NOW,
    );
  }
  await h.tx.orderEvent.updateMany({
    where: { orderId, type: "order.delivered" },
    data: { createdAt: new Date(NOW.getTime() - DAY) },
  });
  await syncOrderLoyalty(h.tx, orderId, NOW, LOYALTY_PORTS);
}

interface Options {
  /** [preț în bani, cantitate] pe fiecare linie. */
  lines?: Array<[number, string]>;
  voucherValue?: number;
  courier?: boolean;
  deliver?: boolean;
}

interface Placed {
  orderId: string;
  user: AccountUser;
  /** id-urile liniilor comenzii, în ordinea din `options.lines`. */
  lines: string[];
  voucher: { id: string; code: string };
}

/** Comandă plătită cu voucher: restul prin transfer confirmat; acoperită integral = fără plată. Facturată și livrată. */
async function delivered(s: Scene, options: Options = {}): Promise<Placed> {
  const { h, world } = s;
  const wanted = options.lines ?? [[30_000, "1"]];
  const made = [];
  for (const [price] of wanted) made.push(await h.product({ price }));
  await addTo(
    world,
    made.map((p, i) => ({ variantId: p.variantId, quantity: wanted[i]![1] })),
  );
  const voucher = await makeVoucher(h.tx, options.voucherValue ?? 20_000);
  const query = {
    owner: world.owner,
    destination: destination(h),
    paymentMethod: "bank_transfer" as const,
    voucherCode: voucher.code,
  };
  const first = await h.checkout.preview(query);
  const offer = first.shipping!.offers.find((o) =>
    options.courier ? o.kind !== "pickup" : o.kind === "pickup",
  )!;
  let preview = await h.checkout.preview({ ...query, offerCode: offer.code });
  const covered = preview.voucher!.applied!.payableMinor === 0;
  const method = covered ? ("voucher" as const) : ("bank_transfer" as const);
  if (covered) {
    preview = await h.checkout.preview({ ...query, offerCode: offer.code, paymentMethod: method });
  }
  const input = await h.input(world.owner, {
    paymentMethod: method,
    shippingOfferCode: offer.code,
    expectedTotalMinor: preview.totals!.totalMinor,
    voucher: { code: voucher.code, expectedAmountMinor: preview.voucher!.applied!.amountMinor },
  });
  const placed = await h.checkout.place(world.owner, input);
  await force(h);
  if (!covered) await confirmBankTransferPayment(h.tx, placed.orderId, { now: NOW });
  await issueDue(s);
  if (options.deliver !== false) await deliver(h, placed.orderId);
  const order = await orderOf(h.tx, placed.orderId);
  const user = await h.tx.user.create({
    data: {
      id: `u_${randomUUID().slice(0, 12)}`,
      name: "Client",
      email: order.email,
      emailVerified: true,
    },
  });
  return {
    orderId: placed.orderId,
    user: { id: user.id, email: user.email, emailVerified: true },
    lines: made.map((p) => order.lines.find((l) => l.sku === p.sku)!.id),
    voucher,
  };
}

const refundDeps = (h: Harness, at = NOW): OrderRefundDeps => ({
  db: h.tx,
  getProvider: async () => null,
  now: () => at,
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

type Extra = { shippingMinor?: number; shippingReason?: string };

const refundOf = (h: Harness, returnId: string, extra: Extra = {}, at = NOW) =>
  refundReturn(refundDeps(h, at), {
    returnId,
    actorLabel: ADMIN.label,
    actorUnlimited: true,
    ...extra,
  });

const confirm = (h: Harness, refundId: string, at = NOW) =>
  confirmManualRefund(refundDeps(h, at), {
    refundId,
    reference: "ext-1",
    actorLabel: ADMIN.label,
  });

async function refundAndConfirm(h: Harness, returnId: string, extra: Extra = {}, at = NOW) {
  const result = await refundOf(h, returnId, extra, at);
  if (result.refundId) await confirm(h, result.refundId, at);
  await force(h);
  return result;
}

const returnRow = (h: Harness, id: string) =>
  h.tx.returnRequest.findUniqueOrThrow({ where: { id }, include: { items: true } });

async function docsOf(h: Harness, orderId: string) {
  const docs = await h.tx.invoice.findMany({
    where: { orderId, kind: { in: ["invoice", "storno"] }, status: { not: "skipped" } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: { lines: { orderBy: { position: "asc" } } },
  });
  const invoice = docs.find((d) => d.kind === "invoice")!;
  return { invoice, stornos: docs.filter((d) => d.kind === "storno") };
}

const brief = (lines: Array<{ kind: string; lineTotalMinor: number; taxMinor: number }>) =>
  lines.map((l) => [l.kind, l.lineTotalMinor, l.taxMinor]);

/** Stornoul restului: după el, suma stornourilor trebuie să fie factura, la ban. */
async function reverseRest(s: Scene, orderId: string) {
  await s.service.requestReverse(orderId, "admin");
  await issueDue(s);
  const { invoice, stornos } = await docsOf(s.h, orderId);
  expect(stornos.map((d) => d.status)).toEqual(stornos.map(() => "issued"));
  expect(stornos.reduce((sum, d) => sum + d.totalMinor, 0)).toBe(invoice.totalMinor);
}

const ledgerOf = async (h: Harness, voucherId: string) =>
  (await h.tx.voucherTransaction.findMany({ where: { voucherId }, orderBy: { seq: "asc" } })).map(
    (row) => `${row.type}:${row.amountMinor}`,
  );

describe("factura unei comenzi plătite cu voucher", () => {
  it("exemplul de TVA: produse 300,00 (TVA 52,07), voucher −200,00 (TVA −34,71), de plată 100,00 (TVA 17,36)", async () => {
    await scene(async (s) => {
      const p = await delivered(s, { deliver: false });
      const { invoice } = await docsOf(s.h, p.orderId);
      expect(invoice.status).toBe("issued");
      expect([invoice.totalMinor, invoice.taxMinor]).toEqual([10_000, 1_736]);
      expect(brief(invoice.lines)).toEqual([
        ["product", 30_000, 5_207],
        ["voucher", 20_000, 3_471],
      ]);
      const [, usage] = invoice.lines;
      expect(usage).toMatchObject({ sku: null, orderLineId: p.lines[0] });
      expect(usage!.title).toContain(`Utilizare voucher cadou …${p.voucher.code.slice(-4)}`);
      expect(usage!.title).not.toContain(p.voucher.code);
      // spre furnizor linia pleacă negativă, iar încasarea e doar suma plătită în bani
      const request = s.requests.at(-1)!;
      expect(request.lines.map((l) => [l.kind, l.lineTotalMinor, l.taxMinor])).toEqual([
        ["product", 30_000, 5_207],
        ["voucher", -20_000, -3_471],
      ]);
      expect(request.payment).toMatchObject({ valueMinor: 10_000 });
      const sent = JSON.stringify(request, (_, v: unknown) => (typeof v === "bigint" ? `${v}` : v));
      expect(sent).not.toContain(p.voucher.code);
    });
  });

  it("cu transport: câte o linie de voucher pe fiecare rând acoperit, iar totalul e comanda minus voucherul", async () => {
    await scene(async (s) => {
      const p = await delivered(s, {
        lines: [
          [10_001, "1"],
          [19_999, "1"],
        ],
        courier: true,
        deliver: false,
      });
      const order = await s.h.tx.order.findUniqueOrThrow({
        where: { id: p.orderId },
        include: { lines: true },
      });
      expect(order.voucherShippingMinor).toBeGreaterThan(0);
      const { invoice } = await docsOf(s.h, p.orderId);
      expect(invoice.status).toBe("issued");
      expect(invoice.totalMinor).toBe(order.totalMinor - 20_000);
      const usage = invoice.lines.filter((l) => l.kind === "voucher");
      expect(usage.reduce((sum, l) => sum + l.lineTotalMinor, 0)).toBe(20_000);
      expect(usage.filter((l) => l.orderLineId === null)).toMatchObject([
        { lineTotalMinor: order.voucherShippingMinor },
      ]);
      expect(usage).toHaveLength(3);
      const gross = invoice.lines.filter((l) => l.kind !== "voucher");
      expect(gross.reduce((sum, l) => sum + l.taxMinor, 0)).toBe(order.taxMinor);
      expect(invoice.taxMinor).toBe(order.taxMinor - usage.reduce((sum, l) => sum + l.taxMinor, 0));
    });
  });

  it("comandă acoperită integral: factură de 0,00 lei, fără încasare", async () => {
    await scene(async (s) => {
      const p = await delivered(s, { voucherValue: 50_000, deliver: false });
      const { invoice } = await docsOf(s.h, p.orderId);
      expect(invoice.status).toBe("issued");
      expect([invoice.totalMinor, invoice.taxMinor]).toEqual([0, 0]);
      expect(s.requests.at(-1)!.payment).toBeNull();
    });
  });

  it("comanda acoperită integral, fără factură emisă, apare în lista «confirmate fără factură»", async () => {
    await scene(async (s) => {
      await s.h.tx.setting.deleteMany({ where: { key: "invoicing.provider" } });
      const p = await delivered(s, { voucherValue: 50_000, deliver: false });
      const { rows } = await listUninvoicedOrders(s.h.tx, { limit: 500 });
      expect(rows.map((r) => r.orderId)).toContain(p.orderId);
    });
  });

  it("anularea unei comenzi facturate: stornoul acoperă tot, la ban, iar voucherul revine", async () => {
    await scene(async (s) => {
      const p = await delivered(s, { deliver: false });
      await reverseRest(s, p.orderId);
    });
  });
});

describe("retur cu voucher", () => {
  it("bucată cu bucată: banii și voucherul se împart proporțional, iar suma lor e exact linia", async () => {
    await scene(async (s) => {
      const p = await delivered(s, {
        lines: [
          [3_333, "3"],
          [20_000, "1"],
        ],
        voucherValue: 20_000,
      });
      const line = await s.h.tx.orderLine.findUniqueOrThrow({ where: { id: p.lines[0]! } });
      expect(line.lineTotalMinor).toBe(9_999);
      let cash = 0;
      let voucher = 0;
      for (let unit = 0; unit < 3; unit += 1) {
        const id = await inspected(s, p, [[p.lines[0]!, "1"]]);
        const result = await refundAndConfirm(s.h, id);
        const row = await returnRow(s.h, id);
        expect(row.status).toBe("refunded");
        expect(row.stornoState).toBe("queued");
        expect(row.items[0]!.refundLineMinor! + row.items[0]!.voucherShareMinor).toBe(3_333);
        expect(row.voucherMinor).toBe(row.items[0]!.voucherShareMinor);
        expect(result.amountMinor).toBe(row.items[0]!.refundLineMinor);
        cash += result.amountMinor;
        voucher += row.voucherMinor;
        await issueDue(s);
      }
      expect(voucher).toBe(line.voucherShareMinor);
      expect(cash).toBe(9_999 - line.voucherShareMinor);
      expect(await voucherState(s.h.tx, p.voucher.id)).toEqual(["active", line.voucherShareMinor]);
      const { stornos } = await docsOf(s.h, p.orderId);
      expect(stornos.map((d) => d.status)).toEqual(["issued", "issued", "issued"]);
      expect(stornos.reduce((sum, d) => sum + d.totalMinor, 0)).toBe(cash);
      expect(stornos[0]!.lines.map((l) => l.kind)).toEqual(["product", "voucher"]);
      expect((await orderOf(s.h.tx, p.orderId)).paymentStatus).toBe("partially_refunded");
      await reverseRest(s, p.orderId);
    });
  });

  it("transportul rambursat se împarte între bani și voucher și nu poate depăși, în total, transportul comenzii", async () => {
    await scene(async (s) => {
      const p = await delivered(s, {
        lines: [
          [10_000, "1"],
          [20_000, "1"],
        ],
        courier: true,
      });
      const order = await s.h.tx.order.findUniqueOrThrow({ where: { id: p.orderId } });
      const id = await inspected(s, p, [[p.lines[0]!, "1"]]);
      const result = await refundAndConfirm(s.h, id, {
        shippingMinor: order.shippingMinor,
        shippingReason: "defect",
      });
      const row = await returnRow(s.h, id);
      expect(row.voucherShippingMinor).toBe(order.voucherShippingMinor);
      expect(row.refundShippingMinor).toBe(order.shippingMinor - order.voucherShippingMinor);
      expect(result.amountMinor).toBe(row.refundProductsMinor! + row.refundShippingMinor);
      expect(row.voucherMinor).toBe(row.items[0]!.voucherShareMinor + row.voucherShippingMinor);
      expect(await voucherState(s.h.tx, p.voucher.id)).toEqual(["active", row.voucherMinor]);
      await issueDue(s);
      const second = await inspected(s, p, [[p.lines[1]!, "1"]]);
      expect(await codeOf(refundOf(s.h, second, { shippingMinor: 1, shippingReason: "x" }))).toBe(
        "RETURN_REFUND_INVALID",
      );
    });
  });

  it("comandă acoperită integral: returul se închide fără bani, voucherul primește partea liniei", async () => {
    await scene(async (s) => {
      const p = await delivered(s, {
        lines: [
          [10_000, "1"],
          [20_000, "1"],
        ],
        voucherValue: 50_000,
      });
      const id = await inspected(s, p, [[p.lines[0]!, "1"]]);
      const result = await refundAndConfirm(s.h, id);
      expect(result).toMatchObject({ refundId: null, amountMinor: 0 });
      expect(await returnRow(s.h, id)).toMatchObject({
        status: "refunded",
        refundProductsMinor: 0,
        voucherMinor: 10_000,
        voucherForfeitedMinor: 0,
        stornoState: "queued",
      });
      expect(await voucherState(s.h.tx, p.voucher.id)).toEqual(["active", 30_000]);
      // a doua apăsare pe același retur nu mai întoarce nimic
      expect(await refundOf(s.h, id)).toMatchObject({ refundId: null, amountMinor: 0 });
      expect(await ledgerOf(s.h, p.voucher.id)).toEqual([
        "issue:50000",
        "redeem:-30000",
        "refund:10000",
      ]);
      await issueDue(s);
      await reverseRest(s, p.orderId);
    });
  });

  it("voucher expirat la momentul returului: partea lui nu se restituie, iar returul și comanda o arată", async () => {
    await scene(async (s) => {
      const p = await delivered(s, {
        lines: [
          [10_000, "1"],
          [20_000, "1"],
        ],
      });
      const id = await inspected(s, p, [[p.lines[0]!, "1"]]);
      const later = new Date(NOW.getTime() + 400 * DAY);
      await refundAndConfirm(s.h, id, {}, later);
      const row = await returnRow(s.h, id);
      expect(row.voucherMinor).toBeGreaterThan(0);
      expect(row.voucherForfeitedMinor).toBe(row.voucherMinor);
      expect(await voucherState(s.h.tx, p.voucher.id)).toEqual(["expired", 0]);
      const events = (await orderOf(s.h.tx, p.orderId)).events.map((e) => e.type);
      expect(events).toContain("voucher.forfeited");
      expect(events).not.toContain("voucher.restored");
    });
  });

  it("rambursare cerută de două ori și confirmată o dată: voucherul primește o singură dată", async () => {
    await scene(async (s) => {
      const p = await delivered(s, {
        lines: [
          [10_000, "1"],
          [20_000, "1"],
        ],
      });
      const id = await inspected(s, p, [[p.lines[0]!, "1"]]);
      const first = await refundOf(s.h, id);
      const again = await refundOf(s.h, id);
      expect(again.refundId).toBe(first.refundId);
      // până la confirmarea banilor, voucherul nu primește nimic
      expect(await voucherState(s.h.tx, p.voucher.id)).toEqual(["used", 0]);
      await confirm(s.h, first.refundId!);
      await force(s.h);
      const row = await returnRow(s.h, id);
      expect(await voucherState(s.h.tx, p.voucher.id)).toEqual(["active", row.voucherMinor]);
      expect(await ledgerOf(s.h, p.voucher.id)).toHaveLength(3);
    });
  });

  it("rambursare liberă urmată de un retur care golește cardul: voucherul revine integral, factura se stornează toată", async () => {
    await scene(async (s) => {
      const p = await delivered(s, {
        lines: [
          [20_000, "1"],
          [12_000, "1"],
        ],
      });
      const lines = await s.h.tx.orderLine.findMany({ where: { orderId: p.orderId } });
      const cashOf = (id: string) => {
        const line = lines.find((l) => l.id === id)!;
        return line.lineTotalMinor - line.voucherShareMinor;
      };
      const free = await requestOrderRefund(refundDeps(s.h), {
        orderId: p.orderId,
        amountMinor: cashOf(p.lines[0]!),
        reason: "gest comercial",
        idempotencyKey: randomUUID(),
        actorLabel: ADMIN.label,
        actorUnlimited: true,
      });
      await confirm(s.h, free.refundId);
      expect(await voucherState(s.h.tx, p.voucher.id)).toEqual(["used", 0]);
      const id = await inspected(s, p, [[p.lines[1]!, "1"]]);
      await refundAndConfirm(s.h, id);
      expect((await orderOf(s.h.tx, p.orderId)).paymentStatus).toBe("refunded");
      expect(await voucherState(s.h.tx, p.voucher.id)).toEqual(["active", 20_000]);
      expect((await returnRow(s.h, id)).stornoState).toBe("covered_by_total");
      await issueDue(s);
      const { invoice, stornos } = await docsOf(s.h, p.orderId);
      // rambursarea liberă stornează banii ei (decizia 2026-12-23), iar stornoul total doar restul
      expect(stornos.map((d) => d.totalMinor)).toEqual([
        cashOf(p.lines[0]!),
        invoice.totalMinor - cashOf(p.lines[0]!),
      ]);
    });
  });

  it("retur parțial, apoi rambursare liberă cu tot restul cardului: voucherul ajunge exact la valoarea folosită, o singură dată", async () => {
    await scene(async (s) => {
      const p = await delivered(s, {
        lines: [
          [3_333, "3"],
          [20_000, "1"],
        ],
      });
      const id = await inspected(s, p, [[p.lines[0]!, "1"]]);
      const first = await refundAndConfirm(s.h, id);
      await issueDue(s);
      const payment = await s.h.tx.payment.findFirstOrThrow({ where: { orderId: p.orderId } });
      const free = await requestOrderRefund(refundDeps(s.h), {
        orderId: p.orderId,
        amountMinor: payment.amountMinor - first.amountMinor,
        reason: "gest comercial",
        idempotencyKey: randomUUID(),
        actorLabel: ADMIN.label,
        actorUnlimited: true,
      });
      await confirm(s.h, free.refundId);
      await force(s.h);
      expect((await orderOf(s.h.tx, p.orderId)).paymentStatus).toBe("refunded");
      expect(await voucherState(s.h.tx, p.voucher.id)).toEqual(["active", 20_000]);
      await issueDue(s);
      const { invoice, stornos } = await docsOf(s.h, p.orderId);
      expect(stornos.map((d) => d.status)).toEqual(["issued", "issued"]);
      expect(stornos.reduce((sum, d) => sum + d.totalMinor, 0)).toBe(invoice.totalMinor);
      // pe stornouri, rândurile de voucher dau exact rândurile de voucher de pe factură
      const usage = (lines: Array<{ kind: string; lineTotalMinor: number }>) =>
        lines.filter((l) => l.kind === "voucher").reduce((sum, l) => sum + l.lineTotalMinor, 0);
      expect(stornos.reduce((sum, d) => sum + usage(d.lines), 0)).toBe(usage(invoice.lines));
    });
  });

  it("cardul golit doar de un retur, cu produse păstrate: comanda NU devine rambursată integral și nimic în plus nu se întoarce", async () => {
    await scene(async (s) => {
      // un singur ban în bani; împărțirea îl lasă tot pe a doua linie
      const p = await delivered(s, {
        lines: [
          [10_000, "1"],
          [10_001, "1"],
        ],
      });
      const lines = await s.h.tx.orderLine.findMany({ where: { orderId: p.orderId } });
      const withCash = lines.find((l) => l.lineTotalMinor - l.voucherShareMinor === 1)!;
      const id = await inspected(s, p, [[withCash.id, "1"]]);
      const result = await refundAndConfirm(s.h, id);
      expect(result.amountMinor).toBe(1);
      expect((await orderOf(s.h.tx, p.orderId)).paymentStatus).toBe("partially_refunded");
      expect(await voucherState(s.h.tx, p.voucher.id)).toEqual([
        "active",
        withCash.voucherShareMinor,
      ]);
      expect((await returnRow(s.h, id)).stornoState).toBe("queued");
      await issueDue(s);
      const { stornos } = await docsOf(s.h, p.orderId);
      expect(stornos.map((d) => d.totalMinor)).toEqual([1]);
    });
  });
});

describe("punctele de loialitate la o comandă cu voucher", () => {
  it("se acumulează doar pe banii plătiți pentru produse, nu și pe partea acoperită de voucher", async () => {
    await scene(async (s) => {
      await delivered(s, {
        lines: [
          [100_000, "2"],
          [100_000, "1"],
        ],
        voucherValue: 100_000,
      });
      const [pending] = await pendingPoints(s.h.tx, s.world.userId);
      expect(pending?.points).toBe(20);
    });
  });

  it("după returul unei bucăți, baza scade doar cu banii întorși", async () => {
    await scene(async (s) => {
      const p = await delivered(s, {
        lines: [[100_000, "3"]],
        voucherValue: 100_000,
      });
      const id = await inspected(s, p, [[p.lines[0]!, "1"]]);
      await refundAndConfirm(s.h, id);
      const [pending] = await pendingPoints(s.h.tx, s.world.userId);
      // 2.000,00 lei plătiți în bani pe 3 bucăți; rămân 2 bucăți → 1.333,34 lei → 13 puncte
      expect(pending?.points).toBe(13);
    });
  });
});

const VIEWER: AdminOrderViewer = { pii: true, payments: true, emails: true };

describe("ce se vede pe ecranele comenzii și ale returului", () => {
  it("comanda din admin și din cont: plata cu voucherul, suma de plată și valoarea nerestituită", async () => {
    await scene(async (s) => {
      const p = await delivered(s, {
        lines: [
          [10_000, "1"],
          [20_000, "1"],
        ],
      });
      const admin = await getAdminOrderDetail(s.h.tx, p.orderId, VIEWER);
      expect(admin!.voucher).toEqual({
        lastFour: p.voucher.code.slice(-4),
        amountMinor: 20_000,
        payableMinor: 10_000,
      });
      expect(JSON.stringify(admin)).not.toContain(p.voucher.code);
      const id = await inspected(s, p, [[p.lines[0]!, "1"]]);
      await refundAndConfirm(s.h, id, {}, new Date(NOW.getTime() + 400 * DAY));
      const row = await returnRow(s.h, id);
      const mine = await getAccountOrder(s.h.tx, p.user, p.orderId, NOW);
      expect(mine!.voucher).toMatchObject({
        amountMinor: 20_000,
        payableMinor: 10_000,
        forfeitedMinor: row.voucherForfeitedMinor,
      });
      expect(
        JSON.stringify(mine, (_, v: unknown) => (typeof v === "bigint" ? `${v}` : v)),
      ).not.toContain(p.voucher.code);
      const ret = await getAdminReturn(s.h.tx, id, true);
      expect(ret).toMatchObject({
        voucherMinor: row.voucherMinor,
        voucherForfeitedMinor: row.voucherForfeitedMinor,
      });
    });
  });
});
