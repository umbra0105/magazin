import { afterAll, describe, expect, it } from "vitest";
import { getDb, type PrismaClient } from "@ecom/db";
import { DemoCarrier } from "@ecom/integrations";
import { createPrismaSettingsStore } from "../settings/prisma-store";
import { SettingsService } from "../settings/settings-service";
import { IntegrationService } from "../integrations/integration-service";
import { createPrismaIntegrationStore } from "../integrations/prisma-store";
import { NOW, codeOf, harness, orderOf, type Harness } from "../test-utils/checkout-fixtures";
import { createFakeCache } from "../test-utils/fake-cache";
import { TEST_APP_KEY } from "../test-utils/payment-fixtures";
import { CarrierConfigService } from "./carrier-config";
import {
  cancelShipment,
  createCarrierShipment,
  createManualShipment,
  listOrderShipments,
  syncShipmentStatuses,
} from "./shipment-service";

/**
 * Ce rămâne în bază de pe vremea adaptorului Sameday direct (scos în mini-faza `woot`), pe Postgres real, în tranzacție anulată:
 * setarea `shipping.carrier`, rândul de integrare cu chei și expedierile. Constrângerea din bază care permite «sameday» rămâne.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const ACTOR = { actorLabel: "admin@test.ro", now: NOW };
const demo = () => new DemoCarrier({ env: { E2E_HARNESS: "1" }, now: () => NOW });

const config = (h: Harness, readSelected: () => Promise<string>) =>
  new CarrierConfigService({
    db: h.tx as unknown as PrismaClient,
    appKey: TEST_APP_KEY,
    env: {},
    readSelected,
    now: () => NOW,
  });

async function placeOrder(h: Harness): Promise<string> {
  const product = await h.product({});
  const owner = await h.fill([{ variantId: product.variantId }]);
  return (await h.checkout.place(owner, await h.input(owner, {}))).orderId;
}

/** O expediere creată de vechiul adaptor: comanda e «pregătită», AWB-ul e deschis. */
async function oldSamedayShipment(h: Harness, createdAt = NOW) {
  const orderId = await placeOrder(h);
  const shipment = await h.tx.shipment.create({
    data: {
      orderId,
      mode: "provider",
      provider: "sameday",
      carrier: "Sameday (direct, easybox)",
      awb: `SD-${orderId.slice(-8)}`,
      providerRef: "vechi",
      createdAt,
    },
  });
  await h.tx.order.update({ where: { id: orderId }, data: { fulfillmentStatus: "fulfilled" } });
  return { orderId, shipmentId: shipment.id, awb: shipment.awb };
}

describe("configurare veche cu sameday", () => {
  it("setarea salvată nu strică citirea setărilor de livrare și nu alege niciun curier", async () => {
    await harness(async (h) => {
      await h.tx.setting.upsert({
        where: { key: "shipping.carrier" },
        create: { key: "shipping.carrier", group: "shipping", value: "sameday" },
        update: { value: "sameday" },
      });
      const settings = new SettingsService(
        createPrismaSettingsStore(h.tx as unknown as PrismaClient),
        createFakeCache().cache,
      );
      expect((await settings.getGroup("shipping")).carrier).toBe("");
      expect((await settings.getGroupUncached("shipping")).carrier).toBe("");
      const carriers = config(h, async () => (await settings.getGroup("shipping")).carrier);
      expect(await carriers.activeCarrier()).toBeNull();
    });
  });

  it("rândul de integrare cu chei rămâne în bază, dar nu se mai afișează și nu se mai folosește", async () => {
    await harness(async (h) => {
      const integrations = new IntegrationService(
        createPrismaIntegrationStore(h.tx as unknown as PrismaClient),
        TEST_APP_KEY,
      );
      await integrations.save({
        type: "shipping",
        provider: "sameday",
        credentials: { username: "u", password: "p", pickupPointId: "1", defaultServiceId: "7" },
        config: { mode: "test" },
        isActive: true,
      });
      const carriers = config(h, async () => "sameday");
      expect(await carriers.activeCarrier()).toBeNull();
      expect(await carriers.getCarrier("sameday")).toBeNull();
      expect(carriers.visibleCodes()).toEqual(["wootpro"]);
      expect((await carriers.list()).map((state) => state.code)).toEqual(["wootpro"]);
      expect(await codeOf(carriers.save("sameday", { isActive: true }))).toBe(
        "SHIPPING_PROVIDER_UNKNOWN",
      );
      expect(await h.tx.integration.count({ where: { provider: "sameday" } })).toBe(1);
    });
  });
});

describe("expediere veche cu sameday", () => {
  it("apare în istoricul comenzii, marcată ca fără curier integrat; una DEMO sau manuală nu e marcată", async () => {
    await harness(async (h) => {
      const old = await oldSamedayShipment(h);
      const [shipment] = await listOrderShipments(h.tx, old.orderId);
      expect(shipment).toMatchObject({
        provider: "sameday",
        carrier: "Sameday (direct, easybox)",
        awb: old.awb,
        courierRemoved: true,
      });
      const orderId = await placeOrder(h);
      await createCarrierShipment(h.tx, orderId, { ...ACTOR, carrier: demo() });
      expect((await listOrderShipments(h.tx, orderId))[0]?.courierRemoved).toBe(false);
      // AWB introdus manual (fără curier în cod) nu e «curier scos»
      const manual = await placeOrder(h);
      await createManualShipment(h.tx, manual, { ...ACTOR, carrier: "Transportator", awb: "M-77" });
      expect((await listOrderShipments(h.tx, manual))[0]).toMatchObject({
        provider: null,
        courierRemoved: false,
      });
    });
  });

  it("sincronizarea stărilor o sare: nu ocupă locul altui AWB și nu numără un eșec", async () => {
    await harness(async (h) => {
      // fără alte expedieri deschise în bază (baza de teste poate avea rânduri comise); totul se anulează la final
      await h.tx.shipment.updateMany({
        where: { mode: "provider", status: { in: ["created", "picked_up", "in_transit"] } },
        data: { status: "cancelled", cancelledAt: NOW },
      });
      await oldSamedayShipment(h, new Date(NOW.getTime() - 3_600_000));
      const orderId = await placeOrder(h);
      await createCarrierShipment(h.tx, orderId, { ...ACTOR, carrier: demo() });
      const asked: string[] = [];
      const result = await syncShipmentStatuses(
        h.tx,
        async (provider) => {
          asked.push(provider);
          return provider === "demo" ? demo() : null;
        },
        { now: NOW, limit: 1 },
      );
      expect(asked).toEqual(["demo"]);
      expect(result).toMatchObject({ checked: 1, failed: 0, more: false });
    });
  });

  it("se poate anula în magazin (fără apel la curier), iar comanda se poate expedia din nou", async () => {
    await harness(async (h) => {
      const old = await oldSamedayShipment(h);
      expect(await cancelShipment(h.tx, old.shipmentId, { ...ACTOR, carrier: null })).toEqual({
        alreadyCancelled: false,
      });
      const order = await orderOf(h.tx, old.orderId);
      expect(order.fulfillmentStatus).toBe("unfulfilled");
      const event = order.events.find((e) => e.type === "shipment.cancelled");
      expect(event?.message).toContain("anulat doar în magazin");
      expect(event?.message).toContain("contul curierului");
      await createCarrierShipment(h.tx, old.orderId, { ...ACTOR, carrier: demo() });
    });
  });

  it("un curier care încă există dar nu e configurat NU se anulează doar în magazin", async () => {
    await harness(async (h) => {
      const old = await oldSamedayShipment(h);
      await h.tx.shipment.update({ where: { id: old.shipmentId }, data: { provider: "wootpro" } });
      expect(await codeOf(cancelShipment(h.tx, old.shipmentId, { ...ACTOR, carrier: null }))).toBe(
        "SHIPMENT_CANNOT_CANCEL",
      );
    });
  });
});
