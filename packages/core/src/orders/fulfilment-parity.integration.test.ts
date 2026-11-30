import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import type { CartOwner } from "../cart/cart-service";
import { grantOrderPoints, pendingPoints } from "../loyalty/order-loyalty";
import { resolveDeliveredAt } from "../returns/return-delivery";
import { listCodReconciliation, markCodCollected } from "../shipping/cod-reconciliation";
import { createManualShipment, markShipmentDelivered } from "../shipping/shipment-service";
import { NOW, codeOf, harness, orderOf, q, type Harness } from "../test-utils/checkout-fixtures";
import {
  addTo,
  destination,
  digitalProduct,
  mixedInput,
  userWorld,
} from "../test-utils/digital-checkout";
import { enableLoyalty, givePoints, putInGroup, setSetting } from "../test-utils/loyalty-fixtures";
import { CARD_SETTINGS, deliver, paidEvent, processorDeps } from "../test-utils/payment-fixtures";
import { markBankTransferPaid } from "./order-payments-admin";
import { markOrderPickedUp } from "./order-pickup";
import { LOYALTY_PORTS } from "./order-service";

/**
 * TESTUL DE PARITATE al mini-fazei `ridicare-incasare` (S1 la orice diferență): fluxurile EXISTENTE de plată și livrare (ridicare
 * cu card și cu transfer, ramburs prin curier cu virarea de la curier, transfer cu curier, comandă mixtă cu ramburs, comenzi fără
 * puncte și cu puncte folosite), pas cu pas, pe Postgres real. După fiecare pas se îngheață: cele trei stări, rândurile de plată,
 * evenimentele comenzii, documentele fiscale puse în coadă, emailurile, stocul, expedierile, lista «Rambursuri de încasat»,
 * punctele (registru, în așteptare, acordare la termen) și accesul digital. Fixture-ul a fost înregistrat pe codul de produs
 * identic cu `main` (`7e242fe`), ÎNAINTE de orice modificare. Nu conține date calendaristice sau identificatori.
 *
 * Înregistrare (doar pe cod neschimbat, de mână): `PARITY_RECORD=1`.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const FIXTURE_URL = new URL("./fulfilment-parity.fixture.json", import.meta.url);
const RECORD = process.env["PARITY_RECORD"] === "1";
const DAY_MS = 86_400_000;
const ACTOR = { actorLabel: "admin@test.ro", now: NOW };

type Method = "cod" | "bank_transfer" | "card";
type Buyer = "guest" | "member" | "partner" | "member-program-off";

interface Placed {
  h: Harness;
  orderId: string;
  paymentId: string | null;
  userId: string | null;
  variantIds: string[];
}

interface Setup {
  buyer: Buyer;
  method: Method;
  delivery: "pickup" | "courier";
  /** Punctele folosite la plasare (clientul primește 500). */
  usePoints?: number;
  /** Adaugă și un produs digital (comandă mixtă). */
  mixed?: boolean;
}

async function place(h: Harness, setup: Setup): Promise<Placed> {
  await setSetting(h.tx, "invoicing.provider", "demo");
  if (setup.buyer !== "member-program-off") await enableLoyalty(h.tx);
  const physical = await h.product({ price: 30_000 });
  const variantIds = [physical.variantId];
  let owner: CartOwner;
  let userId: string | null = null;
  if (setup.buyer === "guest") {
    owner = await h.fill([{ variantId: physical.variantId, quantity: q("2") }]);
  } else {
    const world = await userWorld(h);
    owner = world.owner;
    userId = world.userId;
    if (setup.buyer === "member") await givePoints(h.tx, userId, 500);
    if (setup.buyer === "partner") {
      await putInGroup(h.tx, userId, { pricingType: "none", earnsLoyaltyPoints: false });
    }
    await addTo(world, [{ variantId: physical.variantId, quantity: "2" }]);
    if (setup.mixed) {
      const digital = await digitalProduct(h, 15_000);
      variantIds.push(digital.variantId);
      await addTo(world, [{ variantId: digital.variantId }]);
    }
  }
  const first = await h.checkout.preview({
    owner,
    destination: destination(h),
    paymentMethod: setup.method,
  });
  const offer = first.shipping?.offers.find((o) =>
    setup.delivery === "pickup" ? o.kind === "pickup" : o.kind !== "pickup",
  );
  if (!offer) throw new Error(`fără ofertă: ${JSON.stringify(first.blocked)}`);
  const preview = await h.checkout.preview({
    owner,
    destination: destination(h),
    offerCode: offer.code,
    paymentMethod: setup.method,
    ...(setup.usePoints ? { loyaltyPoints: setup.usePoints } : {}),
  });
  const over = {
    paymentMethod: setup.method,
    shippingOfferCode: offer.code,
    expectedTotalMinor: preview.totals?.totalMinor ?? 1,
    ...(setup.usePoints ? { loyaltyPoints: setup.usePoints } : {}),
  };
  const input = setup.mixed
    ? await mixedInput({ h, owner, userId: userId ?? "" }, over)
    : await h.input(owner, over);
  const result = await h.checkout.place(owner, input);
  return { h, orderId: result.orderId, paymentId: result.paymentId, userId, variantIds };
}

/** Valorile din datele evenimentelor care sunt identificatori (diferă la fiecare rulare) se înlocuiesc. */
const stable = (value: unknown): unknown =>
  JSON.parse(
    JSON.stringify(value ?? null, (key, item: unknown) => {
      if (typeof item === "bigint") return item.toString();
      if (/Id$/.test(key) && typeof item === "string") return "<id>";
      // datele din evenimente vin din ceasul injectat: se păstrează doar distanța față de el
      if (typeof item === "string" && /^\d{4}-\d{2}-\d{2}T/.test(item)) {
        return `NOW+${new Date(item).getTime() - NOW.getTime()}ms`;
      }
      return item;
    }),
  );

const byJson = (a: unknown, b: unknown): number =>
  JSON.stringify(stable(a)).localeCompare(JSON.stringify(stable(b)));

const offset = (date: Date | null | undefined): number | null =>
  date ? date.getTime() - NOW.getTime() : null;

async function snapshot(p: Placed): Promise<unknown> {
  const { h, orderId, userId } = p;
  // tranzacția testului se anulează: verificările amânate la COMMIT se forțează aici
  await h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  await h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL DEFERRED");
  const order = await orderOf(h.tx, orderId);
  const invoices = await h.tx.invoice.findMany({
    where: { orderId },
    select: { kind: true, docKey: true, status: true, totalMinor: true, taxMinor: true },
  });
  const emails = await h.tx.emailDispatch.findMany({
    where: { orderId },
    select: { template: true, audience: true, status: true },
  });
  const shipments = await h.tx.shipment.findMany({
    where: { orderId },
    select: { kind: true, mode: true, status: true, codAmountMinor: true, deliveredAt: true },
  });
  const ledger = await h.tx.loyaltyTransaction.findMany({
    where: { orderId },
    orderBy: { seq: "asc" },
    select: { type: true, points: true, balanceAfter: true },
  });
  const entitlements = await h.tx.digitalEntitlement.findMany({
    where: { orderId },
    select: { grantReason: true, revokedAt: true },
  });
  const inventory = await h.tx.inventoryItem.findMany({
    where: { variantId: { in: p.variantIds }, warehouseId: h.ctx.warehouseId },
    select: { physical: true, committed: true, reserved: true },
  });
  const delivered = await resolveDeliveredAt(h.tx, orderId);
  const pending = userId ? await pendingPoints(h.tx, userId) : [];
  const cod = await listCodReconciliation(h.tx, { limit: 1000 });
  return stable({
    order: {
      status: order.status,
      paymentStatus: order.paymentStatus,
      fulfillmentStatus: order.fulfillmentStatus,
      totalMinor: order.totalMinor,
      taxMinor: order.taxMinor,
      discountMinor: order.discountMinor,
      codFeeMinor: order.codFeeMinor,
      loyaltyPointsUsed: order.loyaltyPointsUsed,
      loyaltyEarnRateMinor: order.loyaltyEarnRateMinor,
      loyaltyPointsToEarn: order.loyaltyPointsToEarn,
      hasEarnDue: order.loyaltyEarnDueAt !== null,
      earnDueDaysAfterDelivery:
        order.loyaltyEarnDueAt && delivered
          ? Math.round((order.loyaltyEarnDueAt.getTime() - delivered.getTime()) / DAY_MS)
          : null,
      granted: order.loyaltyGrantedAt !== null,
      confirmedOffsetMs: offset(order.confirmedAt),
    },
    payments: order.payments.map((payment) => ({
      provider: payment.provider,
      method: payment.method,
      status: payment.status,
      attemptNo: payment.attemptNo,
      amountMinor: payment.amountMinor,
      capturedAmountMinor: payment.capturedAmountMinor,
      capturedCurrency: payment.capturedCurrency,
      captured: payment.capturedAt !== null,
      attentionReason: payment.attentionReason,
      adminRecord:
        (payment.rawPayload as { source?: string } | null)?.source === "admin"
          ? payment.rawPayload
          : null,
    })),
    events: order.events
      .map((event) => [event.type, event.message, event.actorLabel, stable(event.data)])
      .sort(byJson),
    invoices: invoices.sort(byJson),
    emails: emails.sort(byJson),
    shipments: shipments
      .map(({ deliveredAt, ...rest }) => ({ ...rest, delivered: deliveredAt !== null }))
      .sort(byJson),
    commitments: order.stockCommitments
      .map((c) => ({ quantity: c.quantity, status: c.status }))
      .sort(byJson),
    reservations: order.stockReservations
      .map((r) => ({ quantity: r.quantity, status: r.status }))
      .sort(byJson),
    inventory: inventory.sort(byJson),
    inCodList: cod.rows.some((row) => row.orderId === orderId),
    ledger,
    pending: pending
      .filter((row) => row.orderId === orderId)
      .map((row) => ({ points: row.points })),
    entitlements: entitlements.map((e) => ({
      grantReason: e.grantReason,
      revoked: e.revokedAt !== null,
    })),
  });
}

/** Acordarea punctelor: cu o milisecundă înainte de termen (nimic), apoi la termen. Fără termen: nici peste un an. */
async function grantAtDue(p: Placed): Promise<unknown> {
  const order = await orderOf(p.h.tx, p.orderId);
  const due = order.loyaltyEarnDueAt;
  if (!due) {
    const farAhead = new Date(Date.now() + 400 * DAY_MS);
    return {
      before: null,
      at: await grantOrderPoints(p.h.tx, p.orderId, farAhead, LOYALTY_PORTS),
    };
  }
  const before = await grantOrderPoints(
    p.h.tx,
    p.orderId,
    new Date(due.getTime() - 1),
    LOYALTY_PORTS,
  );
  const at = await grantOrderPoints(p.h.tx, p.orderId, new Date(due.getTime()), LOYALTY_PORTS);
  return { before, at };
}

type Step = [label: string, run: (p: Placed) => Promise<unknown>];

const total = async (p: Placed): Promise<number> => (await orderOf(p.h.tx, p.orderId)).totalMinor;

const payCard: Step = [
  "card confirmat de procesator",
  async (p) => {
    const payment = await p.h.tx.payment.findUniqueOrThrow({
      where: { id: p.paymentId as string },
    });
    await deliver(processorDeps(p.h), paidEvent(payment.id, payment.amountMinor));
  },
];
const markPaid: Step = [
  "«Marchează plătit»",
  async (p) =>
    markBankTransferPaid(p.h.tx, p.orderId, {
      amountMinor: await total(p),
      reference: "OP 100",
      ...ACTOR,
    }),
];
const pickUp: Step = [
  "«Marchează ridicată»",
  async (p) => markOrderPickedUp(p.h.tx, p.orderId, ACTOR.actorLabel, NOW),
];
const pickUpAgain: Step = ["«Marchează ridicată» a doua oară", pickUp[1]];
const ship: Step = [
  "AWB manual",
  async (p) =>
    createManualShipment(p.h.tx, p.orderId, {
      ...ACTOR,
      carrier: "Transportator",
      awb: "PARITATE-AWB-1",
    }),
];
const delivered: Step = [
  "expediere livrată",
  async (p) => {
    const shipment = await p.h.tx.shipment.findFirstOrThrow({ where: { orderId: p.orderId } });
    return markShipmentDelivered(p.h.tx, shipment.id, ACTOR);
  },
];
const collect = (label: string, difference: number, accept: boolean): Step => [
  label,
  async (p) =>
    codeOf(
      markCodCollected(p.h.tx, p.orderId, {
        amountMinor: (await total(p)) + difference,
        reference: "OP 200",
        collectedAt: NOW,
        ...(accept ? { acceptDifference: true } : {}),
        ...ACTOR,
      }),
    ),
];
const grant: Step = ["acordarea punctelor la termen", grantAtDue];

interface Scenario {
  name: string;
  setup: Setup;
  steps: Step[];
}

const COURIER_COD: Step[] = [
  ship,
  collect("virare de la curier, suma exactă", 0, false),
  collect("virare repetată", 500, true),
  delivered,
  grant,
];

const SCENARIOS: Scenario[] = [
  {
    name: "01 ridicare cu card, client cu puncte",
    setup: { buyer: "member", method: "card", delivery: "pickup" },
    steps: [payCard, pickUp, pickUpAgain, grant],
  },
  {
    name: "02 ridicare cu transfer, client cu puncte",
    setup: { buyer: "member", method: "bank_transfer", delivery: "pickup" },
    steps: [markPaid, pickUp, grant],
  },
  {
    name: "03 ramburs prin curier, virare exactă, apoi livrare",
    setup: { buyer: "member", method: "cod", delivery: "courier" },
    steps: COURIER_COD,
  },
  {
    name: "04 ramburs prin curier, livrare, apoi virare cu diferență",
    setup: { buyer: "member", method: "cod", delivery: "courier" },
    steps: [
      ship,
      delivered,
      grant,
      collect("diferență fără bifă", -100, false),
      collect("diferență cu bifă", -100, true),
      grant,
    ],
  },
  {
    name: "05 transfer bancar cu curier",
    setup: { buyer: "member", method: "bank_transfer", delivery: "courier" },
    steps: [markPaid, ship, delivered, grant],
  },
  {
    name: "06 comandă mixtă cu ramburs prin curier",
    setup: { buyer: "member", method: "cod", delivery: "courier", mixed: true },
    steps: [ship, delivered, collect("virare de la curier, suma exactă", 0, false), grant],
  },
  {
    name: "07 oaspete, ridicare cu card (fără puncte)",
    setup: { buyer: "guest", method: "card", delivery: "pickup" },
    steps: [payCard, pickUp, grant],
  },
  {
    name: "08 oaspete, ramburs prin curier (fără puncte)",
    setup: { buyer: "guest", method: "cod", delivery: "courier" },
    steps: COURIER_COD,
  },
  {
    name: "09 programul de puncte oprit, ramburs prin curier",
    setup: { buyer: "member-program-off", method: "cod", delivery: "courier" },
    steps: COURIER_COD,
  },
  {
    name: "10 puncte folosite, ridicare cu card",
    setup: { buyer: "member", method: "card", delivery: "pickup", usePoints: 100 },
    steps: [payCard, pickUp, grant],
  },
  {
    name: "11 puncte folosite, ramburs prin curier",
    setup: { buyer: "member", method: "cod", delivery: "courier", usePoints: 100 },
    steps: COURIER_COD,
  },
  {
    name: "12 Partener, ridicare cu transfer (nu acumulează)",
    setup: { buyer: "partner", method: "bank_transfer", delivery: "pickup" },
    steps: [markPaid, pickUp, grant],
  },
  {
    name: "13 ramburs cu ridicare, doar «Marchează ridicată» în nucleu",
    setup: { buyer: "member", method: "cod", delivery: "pickup" },
    steps: [
      pickUp,
      grant,
      collect("funcția virării, pe comanda ridicată (o acceptă și azi)", 0, false),
    ],
  },
];

async function runScenario(scenario: Scenario): Promise<unknown> {
  return harness(
    async (h) => {
      const placed = await place(h, scenario.setup);
      const states: Array<{ step: string; result: unknown; state: unknown }> = [
        { step: "plasare", result: null, state: await snapshot(placed) },
      ];
      for (const [label, run] of scenario.steps) {
        const result = await run(placed);
        states.push({
          step: label,
          result: typeof result === "string" ? result : stable(result),
          state: await snapshot(placed),
        });
      }
      return states.map((entry) =>
        // rezultatul AWB-ului conține identificatorul expedierii
        entry.step === "AWB manual" ? { ...entry, result: null } : entry,
      );
    },
    { settings: CARD_SETTINGS },
  );
}

const recorded: Record<string, unknown> = {};

afterAll(() => {
  if (!RECORD) return;
  const sorted = Object.fromEntries(
    Object.entries(recorded).sort(([a], [b]) => a.localeCompare(b)),
  );
  writeFileSync(fileURLToPath(FIXTURE_URL), `${JSON.stringify(sorted, null, 2)}\n`);
});

const readFixture = (): Record<string, unknown> =>
  JSON.parse(readFileSync(fileURLToPath(FIXTURE_URL), "utf8")) as Record<string, unknown>;

describe("paritatea cu `main` pentru plată și livrare (mini-faza ridicare-incasare)", () => {
  for (const scenario of SCENARIOS) {
    it(scenario.name, { timeout: 60_000 }, async () => {
      const actual = await runScenario(scenario);
      if (RECORD) {
        recorded[scenario.name] = actual;
        return;
      }
      const frozen = readFixture()[scenario.name];
      expect(frozen, "scenariul lipsește din fixture").toBeDefined();
      expect(actual).toEqual(frozen);
    });
  }

  it("fixture-ul are exact scenariile din test și nu e gol", () => {
    if (RECORD) return;
    expect(Object.keys(readFixture()).sort()).toEqual(SCENARIOS.map((s) => s.name).sort());
    expect(SCENARIOS.length).toBeGreaterThanOrEqual(13);
  });
});
