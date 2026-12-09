import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { randomUUID } from "node:crypto";
import { createCustomer, createProduct, uid } from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { readPurchaseEvent } from "./purchase-reader";

/**
 * Faza 17d, evenimentul `purchase` din comanda confirmată, pe Postgres real (tranzacție anulată). Doar comenzi plasate și
 * confirmate; cardul doar după plata confirmată; niciodată o comandă anulată, eșuată sau cu preț de grup; nicio dată personală și
 * niciun cod de cupon în eveniment (santinele cu valori recunoscute pe comandă).
 */
const db = getDb();
afterAll(() => db.$disconnect());

async function placed(
  tx: TestTx,
  over: {
    status?: string;
    paymentStatus?: string;
    paymentMethod?: string;
    groupPricingType?: string;
    products?: number;
  } = {},
) {
  const customer = await createCustomer(tx, { email: "client-santinela@exemplu.test" });
  const channel = await tx.salesChannel.create({ data: { code: `t_${uid()}`, name: "Canal" } });
  const count = over.products ?? 1;
  const method = over.paymentMethod ?? "cod";
  const group =
    over.groupPricingType && over.groupPricingType !== "none"
      ? await tx.customerGroup.create({
          data: {
            name: "Grup test",
            slug: `g-${uid()}`,
            pricingType: over.groupPricingType,
            ...(over.groupPricingType === "discount" ? { discountBps: 500 } : { markupBps: 1200 }),
            earnsLoyaltyPoints: true,
          },
        })
      : null;
  const later = new Date(Date.now() + 3_600_000);
  const order = await tx.order.create({
    select: { id: true, number: true },
    data: {
      number: `T-${uid()}`,
      channelId: channel.id,
      customerId: customer.id,
      email: "client-santinela@exemplu.test",
      phone: "0712345678",
      status: over.status ?? "confirmed",
      paymentStatus: over.paymentStatus ?? "pending",
      subtotalMinor: 10_000 * count,
      shippingMinor: 1_500,
      taxMinor: 1_735 * count + 260,
      totalMinor: 10_000 * count + 1_500,
      taxRateBps: 2100,
      shippingMethodCode: "courier",
      shippingSnapshot: {},
      paymentMethod: method,
      ...(method !== "cod" && { reservationExpiresAt: later }),
      ...(method === "card" && { paymentRetryDeadlineAt: later }),
      ...(group && {
        groupPricingType: group.pricingType,
        customerGroupId: group.id,
        ...(group.pricingType === "discount"
          ? { groupDiscountBps: 500 }
          : { groupMarkupBps: 1200 }),
      }),
      termsAcceptedAt: new Date(),
      termsConsentText: "Sunt de acord",
      termsConsentVersion: "t",
      idempotencyKey: randomUUID(),
      ...(over.status === "cancelled" && { cancelledAt: new Date() }),
    },
  });
  for (let index = 0; index < count; index += 1) {
    const product = await createProduct(tx);
    await tx.orderLine.create({
      data: {
        orderId: order.id,
        variantId: product.variantId,
        sku: `K-${uid()}-${index}`,
        title: "Produs",
        quantity: 10_000n,
        unitSymbol: "buc",
        unitDecimals: 0,
        unitPriceMinor: 10_000,
        lineTotalMinor: 10_000,
        netMinor: 8_265,
        taxMinor: 1_735,
        taxRateBps: 2100,
        stockState: "in_stock",
        shippingClass: "standard",
        productSnapshot: { basis: "unit" },
      },
    });
  }
  return { order, customer };
}

describe("purchase din comanda confirmată", () => {
  it("ramburs plasat: transaction_id = numărul comenzii, valoarea, taxa, transportul, moneda și articolele", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { order } = await placed(tx, { products: 2 });
      const row = await tx.order.findUniqueOrThrow({ where: { id: order.id } });
      const event = await readPurchaseEvent(tx, order.id);
      expect(event).not.toBeNull();
      expect(event?.name).toBe("purchase");
      expect(event?.params).toMatchObject({
        transaction_id: row.number,
        currency: "RON",
        value: 215,
        shipping: 15,
      });
      expect((event?.params["items"] as unknown[]).length).toBe(2);
      expect(event?.params["tax"]).toBeTypeOf("number");
    });
  });

  it.each([
    ["card plătit", { paymentMethod: "card", paymentStatus: "paid" }, true],
    ["card neplătit încă", { paymentMethod: "card", paymentStatus: "pending" }, false],
    ["card eșuat", { paymentMethod: "card", paymentStatus: "failed" }, false],
    ["transfer bancar plasat", { paymentMethod: "bank_transfer", paymentStatus: "pending" }, true],
    ["comandă anulată", { status: "cancelled" }, false],
    ["comandă ciornă", { status: "draft" }, false],
    ["plată anulată", { paymentStatus: "cancelled" }, false],
    ["comandă livrată", { status: "completed", paymentStatus: "paid" }, true],
  ] as const)("%s", async (_name, over, sends) => {
    await inRolledBackTransaction(db, async (tx) => {
      const { order } = await placed(tx, over);
      expect((await readPurchaseEvent(tx, order.id)) !== null).toBe(sends);
    });
  });

  it("o comandă cu preț de grup (fidel, partener): niciun eveniment, ca prețul de grup să nu iasă din magazin", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      for (const kind of ["discount", "cost_plus"]) {
        const { order } = await placed(tx, { groupPricingType: kind });
        expect(await readPurchaseEvent(tx, order.id)).toBeNull();
      }
      const { order: standard } = await placed(tx, { groupPricingType: "none" });
      expect(await readPurchaseEvent(tx, standard.id)).not.toBeNull();
    });
  });

  it("o comandă care nu există: nimic", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      expect(await readPurchaseEvent(tx, "nu-exista")).toBeNull();
    });
  });

  it("santinele: emailul, telefonul, numele clientului și identificatorii lui nu apar în eveniment", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const { order, customer } = await placed(tx);
      const text = JSON.stringify(await readPurchaseEvent(tx, order.id));
      for (const forbidden of [
        "santinela",
        "exemplu.test",
        "0712345678",
        customer.id,
        order.id,
        "coupon",
        "email",
        "user_id",
      ]) {
        expect(text, forbidden).not.toContain(forbidden);
      }
    });
  });
});
