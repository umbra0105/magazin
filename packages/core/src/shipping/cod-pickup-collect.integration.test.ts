import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { grantOrderPoints, pendingPoints } from "../loyalty/order-loyalty";
import { cancelOrder } from "../orders/order-actions";
import { markBankTransferPaid } from "../orders/order-payments-admin";
import { markOrderPickedUp } from "../orders/order-pickup";
import { listAdminOrders } from "../orders/admin-order-list";
import { LOYALTY_PORTS } from "../orders/order-service";
import { resolveReturnWindow } from "../returns/return-delivery";
import { NOW, codeOf, harness, orderOf, type Harness } from "../test-utils/checkout-fixtures";
import {
  addTo,
  destination,
  digitalProduct,
  mixedInput,
  userWorld,
} from "../test-utils/digital-checkout";
import { enableLoyalty, putInGroup, setSetting } from "../test-utils/loyalty-fixtures";
import { CARD_SETTINGS } from "../test-utils/payment-fixtures";
import { listCodReconciliation, markPickedUpAndCollected } from "./cod-reconciliation";
import { createManualShipment } from "./shipment-service";

/**
 * «Marchează ridicată și încasată» (mini-faza `ridicare-incasare`, decizia utilizatorului 2026-11-26): O SINGURĂ acțiune, doar la
 * ramburs CU ridicare personală. Pe Postgres real, în tranzacții anulate cu verificările de la COMMIT forțate; concurența pe date
 * comise e în `loyalty-checkout-concurrency.integration.test.ts`. Ceasul e injectat.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const DAY = 86_400_000;
const ACTOR = "manager@test.ro";

type Buyer = "guest" | "member" | "partner";

async function placed(
  h: Harness,
  options: {
    buyer?: Buyer;
    method?: "cod" | "bank_transfer" | "card";
    delivery?: "pickup" | "courier";
    mixed?: boolean;
  } = {},
) {
  const method = options.method ?? "cod";
  const delivery = options.delivery ?? "pickup";
  const buyer = options.buyer ?? "member";
  await setSetting(h.tx, "invoicing.provider", "demo");
  await enableLoyalty(h.tx);
  const product = await h.product({ price: 30_000 });
  let owner;
  let userId: string | null = null;
  if (buyer === "guest") {
    owner = await h.fill([{ variantId: product.variantId }]);
  } else {
    const world = await userWorld(h);
    owner = world.owner;
    userId = world.userId;
    if (buyer === "partner") {
      await putInGroup(h.tx, userId, { pricingType: "none", earnsLoyaltyPoints: false });
    }
    await addTo(world, [{ variantId: product.variantId }]);
    if (options.mixed) {
      await addTo(world, [{ variantId: (await digitalProduct(h, 15_000)).variantId }]);
    }
  }
  const first = await h.checkout.preview({
    owner,
    destination: destination(h),
    paymentMethod: method,
  });
  const offer = first.shipping!.offers.find((o) =>
    delivery === "pickup" ? o.kind === "pickup" : o.kind !== "pickup",
  )!;
  const over = { paymentMethod: method, shippingOfferCode: offer.code };
  const input = options.mixed
    ? await mixedInput({ h, owner, userId: userId ?? "" }, over)
    : await h.input(owner, over);
  const { orderId } = await h.checkout.place(owner, input);
  const order = await orderOf(h.tx, orderId);
  return { orderId, userId, totalMinor: order.totalMinor };
}

/** Rulează acțiunea și forțează verificările amânate la COMMIT (tranzacția testului se anulează). */
async function collect(
  h: Harness,
  orderId: string,
  amountMinor: number,
  over: { acceptDifference?: boolean; collectedAt?: Date; now?: Date } = {},
) {
  const result = await markPickedUpAndCollected(h.tx, orderId, {
    amountMinor,
    collectedAt: NOW,
    actorLabel: ACTOR,
    now: NOW,
    ...over,
  });
  await h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  await h.tx.$executeRawUnsafe("SET CONSTRAINTS ALL DEFERRED");
  return result;
}

/** Tot ce ar putea atinge acțiunea, ca să se vadă că un refuz sau o repetare nu scriu NIMIC. */
async function footprint(h: Harness, orderId: string) {
  const order = await orderOf(h.tx, orderId);
  return {
    states: [order.status, order.paymentStatus, order.fulfillmentStatus],
    payments: order.payments,
    events: order.events.map((e) => e.type).sort(),
    invoices: await h.tx.invoice.findMany({ where: { orderId }, orderBy: { docKey: "asc" } }),
    emails: await h.tx.emailDispatch.count({ where: { orderId } }),
    entitlements: await h.tx.digitalEntitlement.count({ where: { orderId } }),
    ledger: await h.tx.loyaltyTransaction.count({ where: { orderId } }),
    stock: order.stockCommitments.map((c) => `${c.status}:${c.quantity}`).sort(),
  };
}

describe("«Marchează ridicată și încasată»", () => {
  it("suma exactă: plătită și livrată, O SINGURĂ plată, cu eveniment; fără factură nouă și fără storno", async () => {
    await harness(async (h) => {
      const { orderId, totalMinor } = await placed(h);
      const before = await footprint(h, orderId);
      // la ramburs factura s-a emis (în coadă) la plasare
      expect(before.invoices.map((i) => i.docKey)).toEqual(["invoice"]);

      expect(await collect(h, orderId, totalMinor)).toEqual({
        alreadyPaid: false,
        differenceMinor: 0,
      });

      const after = await orderOf(h.tx, orderId);
      expect([after.status, after.paymentStatus, after.fulfillmentStatus]).toEqual([
        "confirmed",
        "paid",
        "delivered",
      ]);
      expect(after.payments).toHaveLength(1);
      expect(after.payments[0]).toMatchObject({
        status: "paid",
        amountMinor: totalMinor,
        capturedAmountMinor: totalMinor,
        capturedCurrency: "RON",
        attentionReason: null,
      });
      expect(after.payments[0]?.capturedAt?.getTime()).toBe(NOW.getTime());
      // fără referință de extras: nu e virare de curier
      expect(after.payments[0]?.rawPayload).toEqual({ source: "admin", at: "pickup" });
      const events = after.events.filter((e) =>
        ["order.picked_up", "payment.cod_collected"].includes(e.type),
      );
      expect(events.map((e) => e.type).sort()).toEqual([
        "order.picked_up",
        "payment.cod_collected",
      ]);
      expect(events.every((e) => e.actorLabel === ACTOR)).toBe(true);
      expect((await footprint(h, orderId)).invoices).toEqual(before.invoices);
      expect(
        await h.tx.emailDispatch.count({ where: { orderId, template: "order.payment_received" } }),
      ).toBe(0);
      expect((await listCodReconciliation(h.tx, { limit: 1000 })).rows).not.toContainEqual(
        expect.objectContaining({ orderId }),
      );
      // fereastra de retur pornește de la ridicare
      expect((await resolveReturnWindow(h.tx, orderId, new Date())).deliveredAt).not.toBeNull();
    });
  });

  it("sumă diferită fără bifă: refuz, și NIMIC nu se schimbă (nici ridicarea)", async () => {
    await harness(async (h) => {
      const { orderId, totalMinor } = await placed(h);
      const before = await footprint(h, orderId);
      const error = await collect(h, orderId, totalMinor - 100).catch((e: unknown) => e);
      expect(error).toMatchObject({
        code: "ORDER_PAYMENT_AMOUNT_MISMATCH",
        details: {
          expectedMinor: totalMinor,
          receivedMinor: totalMinor - 100,
          differenceMinor: -100,
        },
      });
      expect(await footprint(h, orderId)).toEqual(before);
    });
  });

  it("sumă diferită cu bifă: suma primită se înregistrează și plata intră în «Necesită atenție»", async () => {
    await harness(async (h) => {
      const { orderId, totalMinor } = await placed(h);
      expect(await collect(h, orderId, totalMinor + 250, { acceptDifference: true })).toEqual({
        alreadyPaid: false,
        differenceMinor: 250,
      });
      const [payment] = (await orderOf(h.tx, orderId)).payments;
      expect(payment).toMatchObject({
        status: "paid",
        capturedAmountMinor: totalMinor + 250,
        attentionReason: "amount_mismatch",
      });
      // ca la virarea de la curier: comanda apare în vederea «Necesită atenție» a listei de comenzi
      const order = await orderOf(h.tx, orderId);
      const flagged = await listAdminOrders(
        h.tx,
        { view: "attention", q: order.number },
        { pii: false },
      );
      expect(flagged.rows.map((row) => row.id)).toContain(orderId);
      expect(payment?.attentionResolvedAt).toBeNull();
    });
  });

  it("a doua apăsare (chiar cu altă sumă) nu mai scrie nimic", async () => {
    await harness(async (h) => {
      const { orderId, totalMinor } = await placed(h);
      await collect(h, orderId, totalMinor);
      const before = await footprint(h, orderId);
      expect(await collect(h, orderId, totalMinor + 999, { acceptDifference: true })).toEqual({
        alreadyPaid: true,
        differenceMinor: 0,
      });
      expect(await footprint(h, orderId)).toEqual(before);
    });
  });

  it("intrări invalide: sumă nulă, negativă sau cu zecimale; dată în viitor sau înaintea plasării", async () => {
    await harness(async (h) => {
      const { orderId, totalMinor } = await placed(h);
      const before = await footprint(h, orderId);
      for (const amount of [0, -5, 12.5, Number.NaN]) {
        expect(await codeOf(collect(h, orderId, amount, { acceptDifference: true }))).toBe(
          "ORDER_PAYMENT_AMOUNT_INVALID",
        );
      }
      const order = await orderOf(h.tx, orderId);
      for (const collectedAt of [
        new Date(NOW.getTime() + DAY),
        new Date(order.placedAt.getTime() - 1000),
        new Date(Number.NaN),
      ]) {
        expect(await codeOf(collect(h, orderId, totalMinor, { collectedAt }))).toBe(
          "ORDER_PAYMENT_DATE_INVALID",
        );
      }
      expect(await footprint(h, orderId)).toEqual(before);
    });
  });

  it("atomică: dacă plata nu se poate înregistra, nici ridicarea nu rămâne scrisă", async () => {
    await harness(async (h) => {
      const { orderId, totalMinor } = await placed(h);
      // fără o tentativă de plată în așteptare, pasul de plată pică DUPĂ ce ridicarea s-a scris în aceeași tranzacție
      await h.tx.payment.updateMany({ where: { orderId }, data: { status: "cancelled" } });
      const before = await footprint(h, orderId);
      await expect(collect(h, orderId, totalMinor)).rejects.toThrow();
      expect(await footprint(h, orderId)).toEqual(before);
    });
  });

  it("comanda deja marcată ridicată, dar neîncasată (cazul de dinainte): se încasează, fără a doua ridicare", async () => {
    await harness(async (h) => {
      const { orderId, totalMinor } = await placed(h);
      await markOrderPickedUp(h.tx, orderId, ACTOR, NOW);
      expect(await collect(h, orderId, totalMinor)).toMatchObject({ alreadyPaid: false });
      const after = await orderOf(h.tx, orderId);
      expect(after.paymentStatus).toBe("paid");
      expect(after.events.filter((e) => e.type === "order.picked_up")).toHaveLength(1);
      expect(after.events.filter((e) => e.type === "payment.cod_collected")).toHaveLength(1);
    });
  });
});

describe("la celelalte combinații acțiunea combinată nu există (refuz pe server)", () => {
  const cases: Array<[string, Parameters<typeof placed>[1], string]> = [
    ["ridicare cu card", { method: "card" }, "ORDER_PAYMENT_NOT_PENDING"],
    ["ridicare cu transfer", { method: "bank_transfer" }, "ORDER_PAYMENT_NOT_PENDING"],
    ["ramburs prin curier", { delivery: "courier" }, "ORDER_PICKUP_INVALID"],
  ];
  for (const [name, options, code] of cases) {
    it(`${name}: refuz, fără nicio scriere`, async () => {
      await harness(
        async (h) => {
          const { orderId, totalMinor } = await placed(h, options);
          const before = await footprint(h, orderId);
          expect(await codeOf(collect(h, orderId, totalMinor))).toBe(code);
          expect(await footprint(h, orderId)).toEqual(before);
        },
        { settings: CARD_SETTINGS },
      );
    });
  }

  it("ramburs prin curier cu AWB, în tranzit: tot refuz", async () => {
    await harness(async (h) => {
      const { orderId, totalMinor } = await placed(h, { delivery: "courier" });
      await createManualShipment(h.tx, orderId, {
        carrier: "Transportator",
        awb: "RIDICARE-REFUZ-1",
        actorLabel: ACTOR,
        now: NOW,
      });
      const before = await footprint(h, orderId);
      expect(await codeOf(collect(h, orderId, totalMinor))).toBe("ORDER_PICKUP_INVALID");
      expect(await footprint(h, orderId)).toEqual(before);
    });
  });

  it("transfer deja plătit la ridicare: refuz (nu «deja încasată»)", async () => {
    await harness(async (h) => {
      const { orderId, totalMinor } = await placed(h, { method: "bank_transfer" });
      await markBankTransferPaid(h.tx, orderId, {
        amountMinor: totalMinor,
        reference: "OP 1",
        actorLabel: ACTOR,
        now: NOW,
      });
      expect(await codeOf(collect(h, orderId, totalMinor))).toBe("ORDER_PAYMENT_NOT_PENDING");
    });
  });

  it("comandă anulată sau inexistentă: refuz", async () => {
    await harness(async (h) => {
      const { orderId, totalMinor } = await placed(h);
      await cancelOrder(h.tx, orderId, {
        reason: "anulare de test",
        actorLabel: ACTOR,
        now: NOW,
      });
      const before = await footprint(h, orderId);
      expect(await codeOf(collect(h, orderId, totalMinor))).toBe("ORDER_PAYMENT_NOT_PENDING");
      expect(await footprint(h, orderId)).toEqual(before);
      expect(await codeOf(collect(h, "nu-exista", 1000))).toBe("ORDER_NOT_FOUND");
    });
  });
});

describe("efectele: acces digital și puncte", () => {
  it("comandă mixtă: accesul digital se acordă o singură dată, cu emailul pus în coadă", async () => {
    await harness(async (h) => {
      const { orderId, totalMinor } = await placed(h, { mixed: true });
      expect(await h.tx.digitalEntitlement.count({ where: { orderId } })).toBe(0);
      await collect(h, orderId, totalMinor);
      await collect(h, orderId, totalMinor);
      const rows = await h.tx.digitalEntitlement.findMany({ where: { orderId } });
      expect(rows.map((row) => row.grantReason)).toEqual(["delivery"]);
      expect(
        await h.tx.emailDispatch.count({ where: { orderId, template: "digital.ready" } }),
      ).toBe(1);
    });
  });

  it("client logat: «în așteptare» până la sfârșitul ferestrei de retur; acordarea abia la termen, pe banii încasați", async () => {
    await harness(async (h) => {
      const { orderId, userId, totalMinor } = await placed(h);
      await collect(h, orderId, totalMinor);
      const window = await resolveReturnWindow(h.tx, orderId, new Date());
      const [pending] = await pendingPoints(h.tx, userId as string);
      // 300,00 lei plătiți pentru produse → 3 puncte
      expect(pending).toMatchObject({ orderId, points: 3, availableAt: window.endsAt });
      expect(await h.tx.loyaltyTransaction.count({ where: { orderId } })).toBe(0);
      const due = window.endsAt as Date;
      expect(
        await grantOrderPoints(h.tx, orderId, new Date(due.getTime() - 1), LOYALTY_PORTS),
      ).toBeNull();
      expect(await grantOrderPoints(h.tx, orderId, due, LOYALTY_PORTS)).toBe(3);
    });
  });

  for (const buyer of ["guest", "partner"] as const) {
    it(`${buyer === "guest" ? "oaspete" : "Partener"}: fără puncte în așteptare și fără acordare`, async () => {
      await harness(async (h) => {
        const { orderId, userId, totalMinor } = await placed(h, { buyer });
        await collect(h, orderId, totalMinor);
        if (userId) expect(await pendingPoints(h.tx, userId)).toEqual([]);
        expect(
          await grantOrderPoints(h.tx, orderId, new Date(Date.now() + 400 * DAY), LOYALTY_PORTS),
        ).toBeNull();
        expect(await h.tx.loyaltyTransaction.count({ where: { orderId } })).toBe(0);
      });
    });
  }
});
