import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { getDb, type PrismaClient } from "@ecom/db";
import { DemoInvoiceProvider } from "@ecom/integrations";
import type { InvoiceRequest } from "@ecom/shared";
import type { AccountUser } from "../account/order-ownership";
import { InvoiceService, type InvoiceProviderSource } from "../invoicing/invoice-service";
import { readBalance } from "../loyalty/ledger";
import { earnBaseMinor, syncOrderLoyalty } from "../loyalty/order-loyalty";
import { CardPaymentService, expireDueCardOrders } from "../payments/card-payment-service";
import { requestOrderRefund, type OrderRefundDeps } from "../payments/order-refund";
import { processPaymentEvent } from "../payments/payment-processor";
import { confirmManualRefund } from "../payments/refund-service";
import {
  approveReturn,
  inspectReturn,
  markReturnReceived,
  setReturnAwb,
} from "../returns/return-admin";
import { initiateReturn } from "../returns/return-customer";
import { buildRefundProposal, previewReturnPoints, refundReturn } from "../returns/return-refund";
import { markPickedUpAndCollected } from "../shipping/cod-reconciliation";
import { NOW, harness, orderOf, type Harness } from "../test-utils/checkout-fixtures";
import {
  addTo,
  destination,
  digitalOnlyInput,
  mixedInput,
  userWorld,
  type World,
} from "../test-utils/digital-checkout";
import { enableLoyalty, givePoints, setSetting } from "../test-utils/loyalty-fixtures";
import {
  COMPANY,
  DEMO_CARD,
  SCENARIOS,
  fillFor,
  saleWindow,
  type Scenario,
  type Variant,
} from "../test-utils/parity-scenarios";
import { cancelOrder } from "./order-actions";
import { confirmBankTransferPayment } from "./order-payments";
import { LOYALTY_PORTS, transitionOrder } from "./order-service";

/**
 * TESTUL DE PARITATE al Fazei 15c (vouchere; docs/20, S1 la orice diferență): comenzi FĂRĂ voucher, cu programul de puncte
 * PORNIT și facturarea simulată pornită. Toate cifrele (previzualizare fără și cu puncte, limita de ramburs, pragul de transport,
 * comanda, liniile, plățile, stocul, punctele folosite și de primit, factura trimisă furnizorului și cea păstrată, retururile,
 * rambursările, stornourile, anulările) sunt comparate cu un fixture înregistrat pe `main` NESCHIMBAT (`851ff60`), ÎNAINTE de
 * orice modificare în motor, coș, checkout, plăți, retururi sau facturare. După implementarea voucherelor, cu zero vouchere
 * folosite, trebuie să rămână identice. Fixture-ul nu conține date calendaristice, ceasuri, identificatori, nume sau coduri de
 * produs: doar numere, coduri de stare și durate față de ceasul injectat `NOW`.
 *
 * Coșurile sunt cele 48 din `parity-scenarios.ts`. Variante: `guest`; `fara-puncte` (client cu cont și 500 de puncte, pe care nu
 * le folosește); `user`, `fidel`, `vip`, `partner` (folosesc maximul permis); `standard` (identic cu `user`).
 *
 * O singură abatere de la `main`, voită (decizia 2026-12-23, mini-faza `oblio`): în cele două fluxuri «rambursare parțială, apoi
 * restul», rambursarea de bani stornează o linie, iar stornoul total rămâne doar pe restul facturii. Doar aceste două intrări au
 * fost reînregistrate; suma și TVA-ul celor două stornouri sunt exact ale facturii.
 *
 * Înregistrare (doar pe cod neschimbat, de mână): `PARITY_RECORD=1`.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const FIXTURE_URL = new URL("./voucher-parity.fixture.json", import.meta.url);
const RECORD = process.env["PARITY_RECORD"] === "1";
const DAY = 86_400_000;
const ENV = { NODE_ENV: "development", ECOM_DEMO_PAYMENTS: "1" };
const ADMIN = { label: "admin@test.ro" };

type ParityVariant = Variant | "fara-puncte";
const VARIANTS: readonly ParityVariant[] = [
  "guest",
  "fara-puncte",
  "user",
  "standard",
  "fidel",
  "vip",
  "partner",
];
/** «Client standard» se compară cu «user»; restul variantelor au înregistrarea lor. */
const recordedAs = (variant: ParityVariant): string => (variant === "standard" ? "user" : variant);

const jsonSafe = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value, (_key, item) => (typeof item === "bigint" ? item.toString() : item)),
  );

const offsetMs = (date: Date | null): number | null =>
  date ? date.getTime() - NOW.getTime() : null;

/** Ordinea rândurilor din aceeași tranzacție nu e garantată de bază: se compară sortate după conținut. */
const byContent = <T>(rows: T[]): T[] =>
  rows
    .map((row) => ({ row, key: JSON.stringify(jsonSafe(row)) }))
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((entry) => entry.row);

const force = async (h: Harness) => {
  await h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  await h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL DEFERRED");
};

// ------------------------------------------------------------------------------------------------------------- facturare

interface Billing {
  service: InvoiceService;
  requests: unknown[];
  /** Procesează coada până se golește, cu ceasul injectat care avansează (proforma și factura pot veni în același lot). */
  issue: () => Promise<void>;
}

function billing(h: Harness): Billing {
  const demo = new DemoInvoiceProvider({ env: ENV, now: () => NOW });
  const requests: unknown[] = [];
  const record = (kind: string, request: InvoiceRequest) =>
    requests.push({
      kind,
      payment: request.payment,
      useStock: request.useStock,
      currency: request.currency,
      lines: byContent(
        request.lines.map((line) => ({
          kind: line.kind,
          unitName: line.unitName,
          quantityTicks: line.quantityTicks,
          unitPriceMinor: line.unitPriceMinor,
          lineTotalMinor: line.lineTotalMinor,
          taxMinor: line.taxMinor,
          taxRateBps: line.taxRateBps,
          dischargeStock: line.dischargeStock,
        })),
      ),
    });
  const spy = new Proxy(demo, {
    get(target, property, receiver) {
      const value = Reflect.get(target, property, receiver) as unknown;
      if (typeof value !== "function") return value;
      return (...args: unknown[]) => {
        if (property === "issueInvoice" || property === "issueProforma") {
          record(String(property), args[0] as InvoiceRequest);
        }
        if (property === "reverseInvoice") requests.push({ kind: "reverseInvoice" });
        return (value as (...a: unknown[]) => unknown).apply(target, args);
      };
    },
  });
  const source: InvoiceProviderSource = {
    active: async () => "demo",
    provider: async () => spy,
  };
  let clock = NOW.getTime() + 60_000;
  const service = new InvoiceService({
    db: h.tx as unknown as PrismaClient,
    source,
    now: () => new Date(clock),
  });
  return {
    service,
    requests,
    issue: async () => {
      for (let round = 0; round < 3; round++) {
        await service.processDue();
        clock += 2 * 60_000;
      }
    },
  };
}

async function invoicesOf(h: Harness, orderId: string) {
  const docs = await h.tx.invoice.findMany({
    where: { orderId },
    include: { lines: true },
  });
  return byContent(
    docs.map((doc) => ({
      kind: doc.kind,
      // numărul returului vine dintr-o secvență, iar cheia unei rambursări poartă id-ul ei: se păstrează doar forma cheii
      docKey: doc.docKey.replace(/ret-\d+$/, "ret-#").replace(/refund-[a-z0-9]+$/, "refund-#"),
      status: doc.status,
      totalMinor: doc.totalMinor,
      taxMinor: doc.taxMinor,
      useStock: doc.useStock,
      lastErrorCode: doc.lastErrorCode,
      lines: byContent(
        doc.lines.map((line) => ({
          kind: line.kind,
          hasOrderLine: line.orderLineId !== null,
          unitName: line.unitName,
          quantityTicks: line.quantityTicks,
          unitPriceMinor: line.unitPriceMinor,
          lineTotalMinor: line.lineTotalMinor,
          netMinor: line.netMinor,
          taxMinor: line.taxMinor,
          taxRateBps: line.taxRateBps,
          dischargeStock: line.dischargeStock,
        })),
      ),
    })),
  );
}

// --------------------------------------------------------------------------------------------------------------- comanda

async function orderRecord(h: Harness, orderId: string) {
  const order = await orderOf(h.tx, orderId);
  const ledger = await h.tx.loyaltyTransaction.findMany({
    where: { orderId },
    orderBy: { seq: "asc" },
  });
  return {
    status: order.status,
    paymentStatus: order.paymentStatus,
    fulfillmentStatus: order.fulfillmentStatus,
    subtotalMinor: order.subtotalMinor,
    discountMinor: order.discountMinor,
    shippingMinor: order.shippingMinor,
    codFeeMinor: order.codFeeMinor,
    shippingTaxMinor: order.shippingTaxMinor,
    codFeeTaxMinor: order.codFeeTaxMinor,
    taxMinor: order.taxMinor,
    totalMinor: order.totalMinor,
    taxRateBps: order.taxRateBps,
    paymentMethod: order.paymentMethod,
    shippingMethodCode: order.shippingMethodCode,
    groupPricingType: order.groupPricingType,
    groupAdvantageMinor: order.groupAdvantageMinor,
    hasCustomer: order.customerId !== null,
    loyalty: {
      hasCustomer: order.loyaltyCustomerId !== null,
      pointsUsed: order.loyaltyPointsUsed,
      pointValueMinor: order.loyaltyPointValueMinor,
      vatMode: order.loyaltyVatMode,
      earnRateMinor: order.loyaltyEarnRateMinor,
      pointsToEarn: order.loyaltyPointsToEarn,
      earnBaseMinor: await earnBaseMinor(h.tx, orderId),
      ledger: ledger.map((row) => `${row.type}:${row.points}`),
    },
    reservationOffsetMs: offsetMs(order.reservationExpiresAt),
    retryDeadlineOffsetMs: offsetMs(order.paymentRetryDeadlineAt),
    lines: byContent(
      order.lines.map((line) => ({
        quantity: line.quantity,
        unitPriceMinor: line.unitPriceMinor,
        discountMinor: line.discountMinor,
        lineTotalMinor: line.lineTotalMinor,
        netMinor: line.netMinor,
        taxMinor: line.taxMinor,
        taxRateBps: line.taxRateBps,
        stockState: line.stockState,
        shippingClass: line.shippingClass,
        isDigital: line.isDigital,
        loyaltyDiscountMinor: line.loyaltyDiscountMinor,
        loyaltyDiscountTaxMinor: line.loyaltyDiscountTaxMinor,
        loyaltyEarnEligible: line.loyaltyEarnEligible,
      })),
    ),
    payments: order.payments.map((payment) => ({
      provider: payment.provider,
      method: payment.method,
      status: payment.status,
      amountMinor: payment.amountMinor,
      capturedAmountMinor: payment.capturedAmountMinor,
      refundCommittedMinor: payment.refundCommittedMinor,
      attemptNo: payment.attemptNo,
      attentionReason: payment.attentionReason,
    })),
    events: byContent(order.events.map((event) => event.type)),
    commitments: byContent(
      order.stockCommitments.map((row) => ({ quantity: row.quantity, status: row.status })),
    ),
    reservations: byContent(
      order.stockReservations.map((row) => ({
        quantity: row.quantity,
        status: row.status,
        expiresOffsetMs: offsetMs(row.expiresAt),
      })),
    ),
    entitlements: await h.tx.digitalEntitlement.count({ where: { orderId } }),
  };
}

/** Plata confirmată pe calea reală: card prin notificarea procesatorului, transfer prin «Marchează plătit»; rambursul așteaptă. */
async function confirmPayment(h: Harness, orderId: string, method: string): Promise<void> {
  if (method === "bank_transfer") {
    await confirmBankTransferPayment(h.tx, orderId, { now: NOW });
    return;
  }
  if (method !== "card") return;
  const payment = await h.tx.payment.findFirstOrThrow({
    where: { orderId },
    orderBy: { attemptNo: "desc" },
  });
  await notify(h, payment.id, "paid", payment.amountMinor);
}

async function notify(
  h: Harness,
  paymentId: string,
  outcome: "paid" | "failed",
  amountMinor: number,
): Promise<void> {
  const event = await h.tx.paymentWebhookEvent.create({
    data: {
      provider: "demo",
      eventId: randomUUID(),
      status: "received",
      bodyHash: createHash("sha256").update(randomUUID()).digest("hex"),
      normalized: {
        paymentRef: paymentId,
        providerRef: `demo-${paymentId}`,
        outcome,
        rawStatus: outcome,
        amountMinor,
        currency: "RON",
        cardLast4: null,
      },
      receivedAt: NOW,
    },
  });
  await processPaymentEvent({ db: h.tx, getProvider: async () => null, now: () => NOW }, event.id);
}

// ------------------------------------------------------------------------------------------------- A. cele 48 de coșuri

const MANY_POINTS = 1_000_000;

async function runCart(scenario: Scenario, variant: ParityVariant): Promise<unknown> {
  return harness(
    async (h) => {
      await enableLoyalty(h.tx);
      await setSetting(h.tx, "invoicing.provider", "demo");
      const bills = billing(h);
      const buyer: Variant = variant === "fara-puncte" ? "user" : variant;

      const variants: string[] = [];
      for (const entry of scenario.products) {
        const product = await h.product(entry.opts ?? {});
        variants.push(product.variantId);
        if (entry.salePriceMinor !== undefined) {
          const { start, end } = saleWindow(entry.window);
          await h.tx.productVariant.update({
            where: { id: product.variantId },
            data: { salePrice: entry.salePriceMinor, saleStartsAt: start, saleEndsAt: end },
          });
        }
      }
      if (buyer === "partner") {
        for (const [index, entry] of scenario.products.entries()) {
          const price = entry.opts?.price ?? 19_900;
          await h.tx.productVariant.update({
            where: { id: variants[index] as string },
            data: { costPrice: entry.costMinor ?? Math.floor((price * 60) / 100) },
          });
        }
      }
      const digitalCount = scenario.products.filter((e) => e.opts?.type === "digital").length;
      const digitalOnly = digitalCount === scenario.products.length;
      const { owner, userId } = await fillFor(
        h,
        buyer,
        scenario.products.map((entry, index) => ({
          variantId: variants[index] as string,
          ...(entry.quantity ? { quantity: entry.quantity } : {}),
        })),
      );
      if (userId) await givePoints(h.tx, userId, 500);

      const where = digitalOnly ? null : destination(h);
      const payment = scenario.payment ?? "cod";
      const vatId = scenario.company ? COMPANY.vatId : null;
      const first = await h.checkout.preview({
        owner,
        destination: where,
        paymentMethod: payment,
        vatId,
      });
      const offers = first.shipping?.offers ?? [];
      const wish = scenario.offer ?? "cheapest";
      const chosen =
        wish === "cheapest"
          ? offers.find((offer) => offer.kind !== "pickup")
          : offers.find((offer) => offer.kind === wish);
      const offerCode = chosen?.code ?? "lipsă";

      const previewWith = async (loyaltyPoints: number | undefined) => {
        const preview = await h.checkout.preview({
          owner,
          destination: where,
          offerCode,
          paymentMethod: payment,
          vatId,
          ...(loyaltyPoints === undefined ? {} : { loyaltyPoints }),
        });
        return {
          preview,
          record: {
            blocked: preview.blocked?.code ?? null,
            cartTotals: preview.view.totals,
            freeShipping: preview.view.freeShipping,
            offers:
              preview.shipping?.offers.map((offer) => ({
                code: offer.code,
                priceMinor: offer.priceMinor,
                codFeeMinor: offer.codFeeMinor,
                freeShipping: offer.freeShipping,
              })) ?? null,
            methods: preview.methods,
            totals: preview.totals,
            loyalty: preview.loyalty ?? null,
          },
        };
      };
      const plain = await previewWith(undefined);
      const maxed = await previewWith(MANY_POINTS);
      const applied = maxed.preview.loyalty?.appliedPoints ?? 0;
      const points = variant === "fara-puncte" ? 0 : applied;
      const chosenPreview = points > 0 ? maxed.preview : plain.preview;

      const extra = {
        paymentMethod: payment,
        ...(scenario.company ? { company: COMPANY } : {}),
        ...(points > 0 ? { loyaltyPoints: points } : {}),
        expectedTotalMinor: chosenPreview.totals?.totalMinor ?? 1,
      };
      const world: World = { h, userId: userId ?? "", owner };
      const input = digitalOnly
        ? await digitalOnlyInput(world, extra)
        : digitalCount > 0
          ? await mixedInput(world, { ...extra, shippingOfferCode: offerCode })
          : await h.input(owner, { ...extra, shippingOfferCode: offerCode });

      let outcome: unknown;
      try {
        const placed = await h.checkout.place(owner, input);
        await force(h);
        const atPlacement = await orderRecord(h, placed.orderId);
        await confirmPayment(h, placed.orderId, payment);
        await bills.issue();
        await force(h);
        outcome = {
          kind: "placed",
          atPlacement,
          afterPayment: await orderRecord(h, placed.orderId),
          invoices: await invoicesOf(h, placed.orderId),
          requests: byContent(bills.requests),
          balance: userId ? await readBalance(h.tx, userId) : null,
        };
      } catch (error) {
        outcome = { kind: "refused", code: (error as { code?: string }).code ?? "fără cod" };
      }
      return jsonSafe({
        plain: plain.record,
        maxed: applied > 0 ? maxed.record : null,
        outcome,
      });
    },
    {
      ...(scenario.settings ? { settings: scenario.settings } : {}),
      ...(scenario.shipping ? { shipping: scenario.shipping } : {}),
      ...(scenario.cart ? { cart: scenario.cart } : {}),
    },
  );
}

// ------------------------------------------------------------------------- B. plăți, retururi, rambursări, anulări

interface FlowOptions {
  method: "card" | "bank_transfer" | "cod";
  points: number;
  unit?: number;
  pickup?: boolean;
}

interface Flow {
  h: Harness;
  world: World;
  bills: Billing;
  steps: Record<string, unknown>;
}

const refundDeps = (h: Harness): OrderRefundDeps => ({
  db: h.tx,
  getProvider: async () => null,
  now: () => NOW,
  readLimitMinor: async () => null,
});

interface Placed {
  orderId: string;
  user: AccountUser;
  /** Linia A (2 bucăți) și linia B (1 bucată). */
  a: string;
  b: string;
  shippingMinor: number;
}

/** A 2 × `unit` și B 1 × `unit`, plasată cu metoda și punctele cerute; neplătită. */
async function place(f: Flow, options: FlowOptions): Promise<Placed> {
  const { h, world } = f;
  const unit = options.unit ?? 5_000;
  const a = await h.product({ price: unit });
  const b = await h.product({ price: unit + 1_111 });
  await addTo(world, [{ variantId: a.variantId, quantity: "2" }, { variantId: b.variantId }]);
  const where = destination(h);
  const first = await h.checkout.preview({
    owner: world.owner,
    destination: where,
    paymentMethod: options.method,
  });
  const offer = first.shipping!.offers.find((o) =>
    options.pickup ? o.kind === "pickup" : o.kind !== "pickup",
  )!;
  const preview = await h.checkout.preview({
    owner: world.owner,
    destination: where,
    offerCode: offer.code,
    paymentMethod: options.method,
    ...(options.points ? { loyaltyPoints: options.points } : {}),
  });
  const input = await h.input(world.owner, {
    paymentMethod: options.method,
    shippingOfferCode: offer.code,
    expectedTotalMinor: preview.totals!.totalMinor,
    ...(options.points ? { loyaltyPoints: options.points } : {}),
  });
  const placed = await h.checkout.place(world.owner, input);
  await force(h);
  const order = await orderOf(h.tx, placed.orderId);
  const user = await h.tx.user.create({
    data: {
      id: `u_${randomUUID().slice(0, 12)}`,
      name: "Client",
      email: order.email,
      emailVerified: true,
    },
  });
  const lineOf = (sku: string) => order.lines.find((line) => line.sku === sku)!.id;
  return {
    orderId: placed.orderId,
    user: { id: user.id, email: user.email, emailVerified: true },
    a: lineOf(a.sku),
    b: lineOf(b.sku),
    shippingMinor: order.shippingMinor,
  };
}

/** Livrarea prin tranzițiile reale; momentul din baza de date e mutat relativ la ceasul injectat. */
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

async function snapshot(f: Flow, name: string, orderId: string): Promise<void> {
  await f.bills.issue();
  await force(f.h);
  const refunds = await f.h.tx.refund.findMany({ where: { orderId } });
  const returns = await f.h.tx.returnRequest.findMany({
    where: { orderId },
    include: { items: true },
    orderBy: { number: "asc" },
  });
  const inventory = await f.h.tx.inventoryItem.findMany({
    where: { warehouseId: f.h.ctx.warehouseId },
    select: { physical: true, committed: true, reserved: true },
  });
  f.steps[name] = {
    order: await orderRecord(f.h, orderId),
    invoices: await invoicesOf(f.h, orderId),
    refunds: byContent(
      refunds.map((refund) => ({
        amountMinor: refund.amountMinor,
        status: refund.status,
        kind: refund.kind,
      })),
    ),
    returns: returns.map((ret) => ({
      status: ret.status,
      refundProductsMinor: ret.refundProductsMinor,
      refundShippingMinor: ret.refundShippingMinor,
      stornoState: ret.stornoState,
      hasRefund: ret.refundId !== null,
      items: byContent(
        ret.items.map((item) => ({
          acceptedQty: item.acceptedQty,
          refundLineMinor: item.refundLineMinor,
          loyaltyDiscountMinor: item.loyaltyDiscountMinor,
        })),
      ),
    })),
    inventory: byContent(inventory),
    balance: await readBalance(f.h.tx, f.world.userId),
  };
}

async function returnItems(
  f: Flow,
  p: Placed,
  name: string,
  items: Array<[string, string]>,
  shippingMinor = 0,
): Promise<void> {
  const { h } = f;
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
  const proposal = await buildRefundProposal(h.tx, created.returnId);
  const pointsPreview = await previewReturnPoints(h.tx, created.returnId, shippingMinor);
  let refundOutcome: unknown;
  try {
    const result = await refundReturn(refundDeps(h), {
      returnId: created.returnId,
      actorLabel: ADMIN.label,
      actorUnlimited: true,
      ...(shippingMinor > 0 ? { shippingMinor, shippingReason: "produs defect" } : {}),
    });
    if (result.refundId) {
      await confirmManualRefund(refundDeps(h), {
        refundId: result.refundId,
        reference: "ext-1",
        actorLabel: ADMIN.label,
      });
    }
    refundOutcome = {
      amountMinor: result.amountMinor,
      productsMinor: result.productsMinor,
      shippingMinor: result.shippingMinor,
      hasRefund: result.refundId !== null,
    };
  } catch (error) {
    refundOutcome = { refused: (error as { code?: string }).code ?? "fără cod" };
  }
  f.steps[`${name}: propunere`] = {
    productsMinor: proposal.productsMinor,
    loyaltyDiscountMinor: proposal.loyaltyDiscountMinor,
    lines: byContent(
      proposal.lines.map((line) => ({
        refundLineMinor: line.refundLineMinor,
        loyaltyDiscountMinor: line.loyaltyDiscountMinor,
      })),
    ),
    pointsPreview,
    refund: refundOutcome,
  };
  await snapshot(f, name, p.orderId);
}

const cardService = (h: Harness) =>
  new CardPaymentService({
    db: h.tx,
    getProvider: async () => null,
    now: () => NOW,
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

async function paidAndDelivered(f: Flow, options: FlowOptions): Promise<Placed> {
  const p = await place(f, options);
  await snapshot(f, "01 plasată", p.orderId);
  await confirmPayment(f.h, p.orderId, options.method);
  await snapshot(f, "02 plătită", p.orderId);
  await deliver(f.h, p.orderId);
  await snapshot(f, "03 livrată", p.orderId);
  return p;
}

const FLOWS: ReadonlyArray<{ name: string; run: (f: Flow) => Promise<void> }> = [
  ...(["card", "bank_transfer"] as const).flatMap((method) =>
    [0, 90].map((points) => ({
      name: `retur parțial apoi restul, ${method}, ${points} puncte`,
      run: async (f: Flow) => {
        const p = await paidAndDelivered(f, { method, points });
        await returnItems(f, p, "04 primul retur", [[p.a, "1"]]);
        await returnItems(f, p, "05 al doilea retur", [
          [p.a, "1"],
          [p.b, "1"],
        ]);
      },
    })),
  ),
  ...[0, 90].map((points) => ({
    name: `retur total cu transportul adăugat, card, ${points} puncte`,
    run: async (f: Flow) => {
      const p = await paidAndDelivered(f, { method: "card", points });
      await returnItems(
        f,
        p,
        "04 retur total",
        [
          [p.a, "2"],
          [p.b, "1"],
        ],
        p.shippingMinor,
      );
    },
  })),
  ...[0, 60].map((points) => ({
    name: `ramburs la ridicare «ridicată și încasată», apoi retur parțial, ${points} puncte`,
    run: async (f: Flow) => {
      const p = await place(f, { method: "cod", points, pickup: true });
      await snapshot(f, "01 plasată", p.orderId);
      const order = await orderOf(f.h.tx, p.orderId);
      await markPickedUpAndCollected(f.h.tx, p.orderId, {
        amountMinor: order.totalMinor,
        collectedAt: NOW,
        actorLabel: ADMIN.label,
        now: NOW,
      });
      await f.h.tx.orderEvent.updateMany({
        where: { orderId: p.orderId, type: "order.picked_up" },
        data: { createdAt: new Date(NOW.getTime() - DAY) },
      });
      await syncOrderLoyalty(f.h.tx, p.orderId, NOW, LOYALTY_PORTS);
      await snapshot(f, "02 ridicată și încasată", p.orderId);
      await returnItems(f, p, "03 retur", [[p.b, "1"]]);
    },
  })),
  ...(["cod", "bank_transfer", "card"] as const).flatMap((method) =>
    [0, 90].map((points) => ({
      name: `anulare de admin înainte de livrare, ${method}, ${points} puncte`,
      run: async (f: Flow) => {
        const p = await place(f, { method, points });
        await snapshot(f, "01 plasată", p.orderId);
        await cancelOrder(f.h.tx, p.orderId, {
          reason: "cerere client",
          actorLabel: ADMIN.label,
          now: NOW,
        });
        await snapshot(f, "02 anulată", p.orderId);
      },
    })),
  ),
  ...[0, 90].map((points) => ({
    name: `anulare de admin a unei comenzi plătite cu cardul, ${points} puncte`,
    run: async (f: Flow) => {
      const p = await place(f, { method: "card", points });
      await confirmPayment(f.h, p.orderId, "card");
      await snapshot(f, "01 plătită", p.orderId);
      await cancelOrder(f.h.tx, p.orderId, {
        reason: "cerere client",
        actorLabel: ADMIN.label,
        now: NOW,
        acknowledgePaid: true,
      });
      await snapshot(f, "02 anulată", p.orderId);
    },
  })),
  ...[0, 90].map((points) => ({
    name: `rambursare parțială, apoi restul, din ecranul plăților, ${points} puncte`,
    run: async (f: Flow) => {
      const p = await paidAndDelivered(f, { method: "card", points });
      const paid = (await orderOf(f.h.tx, p.orderId)).totalMinor;
      for (const [name, amountMinor] of [
        ["04 rambursare parțială", 1_234],
        ["05 rambursarea restului", paid - 1_234],
      ] as const) {
        const result = await requestOrderRefund(refundDeps(f.h), {
          orderId: p.orderId,
          amountMinor,
          reason: "gest comercial",
          idempotencyKey: randomUUID(),
          actorLabel: ADMIN.label,
          actorUnlimited: true,
        });
        await confirmManualRefund(refundDeps(f.h), {
          refundId: result.refundId,
          reference: "ext-2",
          actorLabel: ADMIN.label,
        });
        await snapshot(f, name, p.orderId);
      }
    },
  })),
  ...[0, 90].map((points) => ({
    name: `card eșuat, reîncercare, apoi plată, ${points} puncte`,
    run: async (f: Flow) => {
      const p = await place(f, { method: "card", points });
      const first = await f.h.tx.payment.findFirstOrThrow({ where: { orderId: p.orderId } });
      await notify(f.h, first.id, "failed", first.amountMinor);
      await snapshot(f, "01 plată eșuată", p.orderId);
      const service = cardService(f.h);
      const { token } = await service.issueRetryToken(p.orderId);
      await service.startRetry(token);
      await snapshot(f, "02 reîncercare", p.orderId);
      await confirmPayment(f.h, p.orderId, "card");
      await snapshot(f, "03 plătită", p.orderId);
    },
  })),
  ...[0, 90].map((points) => ({
    name: `card abandonat, anulat la sfârșitul ferestrei, ${points} puncte`,
    run: async (f: Flow) => {
      const p = await place(f, { method: "card", points });
      await expireDueCardOrders(f.h.tx, { now: new Date(NOW.getTime() + 2 * DAY) });
      await snapshot(f, "01 anulată automat", p.orderId);
    },
  })),
];

async function runFlow(run: (f: Flow) => Promise<void>): Promise<unknown> {
  return harness(
    async (h) => {
      await enableLoyalty(h.tx);
      await setSetting(h.tx, "invoicing.provider", "demo");
      const world = await userWorld(h);
      await givePoints(h.tx, world.userId, 500);
      const f: Flow = { h, world, bills: billing(h), steps: {} };
      await run(f);
      return jsonSafe({ steps: f.steps, requests: byContent(f.bills.requests) });
    },
    { settings: { cardProvider: DEMO_CARD } },
  );
}

// -------------------------------------------------------------------------------------------------------------- testul

type Fixture = Record<string, Record<string, unknown>>;
const recorded: Fixture = {};

afterAll(() => {
  if (!RECORD) return;
  const sorted = Object.fromEntries(
    Object.entries(recorded)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([group, entries]) => [
        group,
        Object.fromEntries(Object.entries(entries).sort(([a], [b]) => a.localeCompare(b))),
      ]),
  );
  writeFileSync(fileURLToPath(FIXTURE_URL), `${JSON.stringify(sorted, null, 2)}\n`);
});

let cached: Fixture | null = null;
const readFixture = (): Fixture =>
  (cached ??= JSON.parse(readFileSync(fileURLToPath(FIXTURE_URL), "utf8")) as Fixture);

function compare(group: string, name: string, actual: unknown, record: boolean): void {
  if (RECORD) {
    if (record) (recorded[group] ??= {})[name] = actual;
    return;
  }
  const frozen = readFixture()[group]?.[name];
  expect(frozen, "scenariul lipsește din fixture").toBeDefined();
  expect(actual).toEqual(frozen);
}

describe("paritatea cu `main` pentru comenzi fără voucher (Faza 15c)", () => {
  for (const variant of VARIANTS) {
    for (const scenario of SCENARIOS) {
      it(`[${variant}] ${scenario.name}`, async () => {
        const actual = await runCart(scenario, variant);
        // la înregistrare, «standard» se compară pe loc cu «user» abia la rularea de verificare
        compare(recordedAs(variant), scenario.name, actual, variant !== "standard");
      });
    }
  }

  for (const flow of FLOWS) {
    it(`[flux] ${flow.name}`, async () => {
      compare("flux", flow.name, await runFlow(flow.run), true);
    });
  }

  it("fixture-ul are exact variantele, coșurile și fluxurile din test", () => {
    if (RECORD) return;
    const fixture = readFixture();
    const carts = [...new Set(VARIANTS.map(recordedAs))];
    expect(Object.keys(fixture).sort()).toEqual([...carts, "flux"].sort());
    for (const variant of carts) {
      expect(Object.keys(fixture[variant] ?? {}).sort()).toEqual(
        SCENARIOS.map((scenario) => scenario.name).sort(),
      );
    }
    expect(Object.keys(fixture["flux"] ?? {}).sort()).toEqual(
      FLOWS.map((flow) => flow.name).sort(),
    );
  });

  it("fixture-ul nu e gol: comenzi plasate cu puncte, facturi emise și stornouri", () => {
    if (RECORD) return;
    const fixture = readFixture();
    type Cart = {
      outcome: {
        kind: string;
        atPlacement?: { loyalty: { pointsUsed: number } };
        invoices?: Array<{ status: string }>;
      };
    };
    const carts = Object.values(fixture["user"] ?? {}) as Cart[];
    expect(carts.filter((c) => c.outcome.kind === "placed").length).toBeGreaterThanOrEqual(24);
    expect(
      carts.filter((c) => (c.outcome.atPlacement?.loyalty.pointsUsed ?? 0) > 0).length,
    ).toBeGreaterThanOrEqual(20);
    expect(
      carts.filter((c) => c.outcome.invoices?.some((doc) => doc.status === "issued")).length,
    ).toBeGreaterThanOrEqual(24);
    const flows = JSON.stringify(fixture["flux"]);
    expect(flows).toContain('"kind":"storno"');
    expect(flows).toContain('"status":"refunded"');
    expect(flows).toContain('"release:90"');
  });
});
