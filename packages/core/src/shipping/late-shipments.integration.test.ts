import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { ForbiddenError, UnauthenticatedError } from "@ecom/shared";
import { listNotifications } from "../notifications/admin-notifications";
import type { PermissionSubject } from "../rbac/can";
import { NOW, harness, type Harness } from "../test-utils/checkout-fixtures";
import {
  LATE_SHIPMENTS_SCAN_LIMIT,
  listLateShipments,
  notifyLateShipments,
  type LateSettings,
} from "./late-shipments";

/**
 * Colete întârziate pe Postgres real, în tranzacție anulată (Faza 20a). Nu presupun seed: comenzile vin din fixture-uri, iar
 * expedierile se scriu direct cu date RELATIVE la `NOW` (ceasul e injectat). Baza comună poate avea expedieri comise de alte teste:
 * toate verificările se fac pe expedierile create aici.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const SETTINGS: LateSettings = {
  timeZone: "Europe/Bucharest",
  nonWorkingDates: [],
  lateAfterWorkdays: 3,
};
const DAY = 86_400_000;
const ago = (days: number, hours = 0) => new Date(NOW.getTime() - days * DAY - hours * 3_600_000);

const reader: PermissionSubject = {
  userId: "u-reader",
  email: "citire@exemplu.invalid",
  roles: ["accountant"],
  permissions: new Set(["admin.access", "reports.read"]),
};
const blind: PermissionSubject = {
  userId: "u-blind",
  email: "orb@exemplu.invalid",
  roles: ["support"],
  permissions: new Set(["admin.access", "orders.read"]),
};

async function place(h: Harness): Promise<string> {
  const product = await h.product();
  const owner = await h.fill([{ variantId: product.variantId }]);
  const result = await h.checkout.place(owner, await h.input(owner));
  return result.orderId;
}

interface ShipmentSpec {
  status: string;
  createdAt: Date;
  kind?: string;
  provider?: string | null;
  mode?: string;
  events?: Array<{ code: string; label: string; occurredAt: Date }>;
}

async function shipment(h: Harness, spec: ShipmentSpec) {
  const orderId = await place(h);
  const awb = `AWB-${randomUUID().slice(0, 8)}`;
  const provider = spec.provider === undefined ? "wootpro" : spec.provider;
  const created = await h.tx.shipment.create({
    data: {
      orderId,
      kind: spec.kind ?? "outbound",
      mode: spec.mode ?? (provider ? "provider" : "manual"),
      provider,
      carrier: provider ? "wootPRO" : "Transportator",
      awb,
      status: spec.status,
      createdAt: spec.createdAt,
      deliveredAt: spec.status === "delivered" ? ago(1) : null,
      cancelledAt: spec.status === "cancelled" ? ago(1) : null,
    },
  });
  for (const [i, event] of (spec.events ?? []).entries()) {
    await h.tx.shipmentEvent.create({
      data: {
        shipmentId: created.id,
        eventKey: `ev-${i}`,
        code: event.code,
        label: event.label,
        occurredAt: event.occurredAt,
      },
    });
  }
  return { id: created.id, orderId, awb };
}

const mine = <T extends { shipmentId: string }>(rows: T[], ids: string[]) =>
  rows.filter((row) => ids.includes(row.shipmentId));

describe("definiția, pe date reale", () => {
  it("intră neridicatul și nelivratul peste prag; nu intră livratul, anulatul, returul și cele recente", async () => {
    await harness(async (h) => {
      const notPicked = await shipment(h, { status: "created", createdAt: ago(10) });
      const notDelivered = await shipment(h, {
        status: "in_transit",
        createdAt: ago(12),
        events: [{ code: "3", label: "Ridicat", occurredAt: ago(9) }],
      });
      const manual = await shipment(h, {
        status: "in_transit",
        createdAt: ago(10),
        provider: null,
      });
      const pickedRecently = await shipment(h, {
        status: "in_transit",
        createdAt: ago(12),
        events: [{ code: "3", label: "Ridicat", occurredAt: ago(1) }],
      });
      const fresh = await shipment(h, { status: "created", createdAt: ago(0, 1) });
      const delivered = await shipment(h, { status: "delivered", createdAt: ago(20) });
      const cancelledState = await shipment(h, { status: "cancelled", createdAt: ago(20) });
      const returned = await shipment(h, { status: "returned", createdAt: ago(20) });
      const parent = await shipment(h, { status: "delivered", createdAt: ago(30) });
      const returnShipment = await h.tx.shipment.create({
        data: {
          orderId: parent.orderId,
          kind: "return",
          mode: "provider",
          provider: "wootpro",
          carrier: "wootPRO",
          awb: `RET-${randomUUID().slice(0, 8)}`,
          status: "created",
          parentId: parent.id,
          createdAt: ago(20),
        },
      });
      const all = [
        notPicked,
        notDelivered,
        manual,
        pickedRecently,
        fresh,
        delivered,
        cancelledState,
        returned,
        parent,
        { id: returnShipment.id },
      ].map((s) => s.id);

      const rows = mine(await listLateShipments(h.tx, reader, SETTINGS, NOW), all);
      expect(rows.map((r) => [r.shipmentId, r.kind]).sort()).toEqual(
        [
          [notPicked.id, "not_picked_up"],
          [notDelivered.id, "not_delivered"],
          [manual.id, "not_delivered"],
        ].sort(),
      );
      const byId = new Map(rows.map((r) => [r.shipmentId, r]));
      expect(byId.get(notPicked.id)).toMatchObject({
        orderId: notPicked.orderId,
        awb: notPicked.awb,
        carrier: "wootPRO",
        href: `/admin/comenzi/${notPicked.orderId}`,
      });
      // nelivratul se numără de la ridicare (9 zile), nu de la creare (12): mai puține zile lucrătoare decât neridicatul vechi
      expect(byId.get(notDelivered.id)?.startedAt).toEqual(ago(9));
      expect(byId.get(manual.id)?.startedAt).toEqual(ago(10));
      expect(rows.every((r) => r.workdaysElapsed >= SETTINGS.lateAfterWorkdays)).toBe(true);
    });
  });

  it("filtrele pe fel și pe curier", async () => {
    await harness(async (h) => {
      const notPicked = await shipment(h, { status: "created", createdAt: ago(10) });
      const manual = await shipment(h, {
        status: "in_transit",
        createdAt: ago(10),
        provider: null,
      });
      const ids = [notPicked.id, manual.id];
      expect(
        mine(
          await listLateShipments(h.tx, reader, SETTINGS, NOW, { kind: "not_picked_up" }),
          ids,
        ).map((r) => r.shipmentId),
      ).toEqual([notPicked.id]);
      expect(
        mine(
          await listLateShipments(h.tx, reader, SETTINGS, NOW, { carrier: "Transportator" }),
          ids,
        ).map((r) => r.shipmentId),
      ).toEqual([manual.id]);
    });
  });

  it("pragul din setări și calendarul: aceeași expediere, alt prag, altă zi liberă", async () => {
    await harness(async (h) => {
      // NOW = sâmbătă 2030-06-15. Creat vineri 2030-06-07 (zi lucrătoare): luni 10 … vineri 14 sunt 5 zile lucrătoare complete.
      const s = await shipment(h, {
        status: "created",
        createdAt: new Date("2030-06-07T09:00:00Z"),
      });
      const late = async (settings: LateSettings) =>
        mine(await listLateShipments(h.tx, reader, settings, NOW), [s.id]).length;
      expect(await late({ ...SETTINGS, lateAfterWorkdays: 5 })).toBe(1);
      expect(await late({ ...SETTINGS, lateAfterWorkdays: 6 })).toBe(0);
      // o sărbătoare în interval mută termenul: 5 zile lucrătoare nu mai sunt complete
      expect(
        await late({ ...SETTINGS, lateAfterWorkdays: 5, nonWorkingDates: ["2030-06-12"] }),
      ).toBe(0);
    });
  });

  it("pragul invalid din setări e respins, nu ignorat", async () => {
    await harness(async (h) => {
      await expect(
        listLateShipments(h.tx, reader, { ...SETTINGS, lateAfterWorkdays: 0 }, NOW),
      ).rejects.toThrow(RangeError);
      await expect(
        listLateShipments(h.tx, reader, { ...SETTINGS, lateAfterWorkdays: 31 }, NOW),
      ).rejects.toThrow(RangeError);
    });
  });

  it("plafonul de citire e finit și mai mare decât orice depozit real de expedieri deschise", () => {
    expect(LATE_SHIPMENTS_SCAN_LIMIT).toBeGreaterThanOrEqual(1000);
  });
});

describe("permisiunea e verificată în serviciu", () => {
  it("fără utilizator: neautentificat; fără `reports.read`: interzis; cu ea: lista", async () => {
    await harness(async (h) => {
      await expect(listLateShipments(h.tx, null, SETTINGS, NOW)).rejects.toBeInstanceOf(
        UnauthenticatedError,
      );
      await expect(listLateShipments(h.tx, blind, SETTINGS, NOW)).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(listLateShipments(h.tx, reader, SETTINGS, NOW)).resolves.toBeInstanceOf(Array);
    });
  });
});

describe("notificarea internă", () => {
  it("o singură dată pe expediere și fel; a doua rulare și al doilea worker nu o dublează", async () => {
    await harness(async (h) => {
      const a = await shipment(h, { status: "created", createdAt: ago(10) });
      const b = await shipment(h, {
        status: "in_transit",
        createdAt: ago(10),
        provider: null,
      });
      const keys = [`shipment_late:${a.id}:not_picked_up`, `shipment_late:${b.id}:not_delivered`];
      const countMine = () => h.tx.adminNotification.count({ where: { dedupKey: { in: keys } } });

      const first = await notifyLateShipments(h.tx, SETTINGS, NOW);
      expect(first.created).toBeGreaterThanOrEqual(2);
      expect(await countMine()).toBe(2);
      // aceeași zi, a doua rulare și un al doilea worker (simulat: aceeași funcție, aceeași stare)
      const second = await notifyLateShipments(h.tx, SETTINGS, NOW);
      const third = await notifyLateShipments(h.tx, SETTINGS, new Date(NOW.getTime() + 3_600_000));
      expect(second.created).toBe(0);
      expect(third.created).toBe(0);
      expect(await countMine()).toBe(2);
    });
  });

  it("conținutul: tip, permisiune, legătură spre comandă, context cu numărul comenzii, titlu fără date personale", async () => {
    await harness(async (h) => {
      const a = await shipment(h, { status: "created", createdAt: ago(10) });
      await notifyLateShipments(h.tx, SETTINGS, NOW);
      const row = await h.tx.adminNotification.findUniqueOrThrow({
        where: { dedupKey: `shipment_late:${a.id}:not_picked_up` },
      });
      const order = await h.tx.order.findUniqueOrThrow({ where: { id: a.orderId } });
      expect(row).toMatchObject({
        kind: "shipment_late",
        permission: "reports.read",
        href: `/admin/comenzi/${a.orderId}`,
        context: `Comanda ${order.number} · Neridicat peste prag`,
      });
      expect(row.title).toBe("Colet întârziat");
    });
  });

  it("apare în clopoțel doar cu `reports.read`", async () => {
    await harness(async (h) => {
      await h.tx.adminNotification.deleteMany({});
      await shipment(h, { status: "created", createdAt: ago(10) });
      await notifyLateShipments(h.tx, SETTINGS, NOW);
      const user = (permissions: string[]) => ({
        userId: "u-any",
        permissions: new Set(permissions),
      });
      const withIt = await listNotifications(h.tx, user(["reports.read", "orders.read"]));
      const without = await listNotifications(h.tx, user(["orders.read", "payments.read"]));
      expect(withIt.filter((n) => n.kind === "shipment_late")).toHaveLength(1);
      expect(without.filter((n) => n.kind === "shipment_late")).toHaveLength(0);
    });
  });

  it("o expediere rezolvată nu mai produce notificări noi, iar cele vechi rămân", async () => {
    await harness(async (h) => {
      const a = await shipment(h, { status: "created", createdAt: ago(10) });
      await notifyLateShipments(h.tx, SETTINGS, NOW);
      const key = `shipment_late:${a.id}:not_picked_up`;
      expect(await h.tx.adminNotification.count({ where: { dedupKey: key } })).toBe(1);
      await h.tx.shipment.update({
        where: { id: a.id },
        data: { status: "delivered", deliveredAt: NOW },
      });
      const after = await notifyLateShipments(h.tx, SETTINGS, NOW);
      expect(after.created).toBe(0);
      expect(mine(await listLateShipments(h.tx, reader, SETTINGS, NOW), [a.id])).toHaveLength(0);
      expect(await h.tx.adminNotification.count({ where: { dedupKey: key } })).toBe(1);
    });
  });

  it("aceeași expediere care trece din «neridicat» în «nelivrat» primește a doua notificare, pe alt fel", async () => {
    await harness(async (h) => {
      const a = await shipment(h, { status: "created", createdAt: ago(20) });
      await notifyLateShipments(h.tx, SETTINGS, NOW);
      await h.tx.shipment.update({ where: { id: a.id }, data: { status: "in_transit" } });
      await h.tx.shipmentEvent.create({
        data: {
          shipmentId: a.id,
          eventKey: "pick",
          code: "3",
          label: "Ridicat",
          occurredAt: ago(10),
        },
      });
      await notifyLateShipments(h.tx, SETTINGS, NOW);
      const kinds = await h.tx.adminNotification.findMany({
        where: { dedupKey: { startsWith: `shipment_late:${a.id}:` } },
        select: { dedupKey: true },
      });
      expect(kinds.map((k) => k.dedupKey).sort()).toEqual([
        `shipment_late:${a.id}:not_delivered`,
        `shipment_late:${a.id}:not_picked_up`,
      ]);
    });
  });
});

describe("doar citire și fără date personale", () => {
  it("nu schimbă nicio stare: comenzi, expedieri, evenimente, emailuri, plăți", async () => {
    await harness(async (h) => {
      const a = await shipment(h, { status: "created", createdAt: ago(10) });
      const snapshot = async () => ({
        orders: await h.tx.order.findMany({
          where: { id: a.orderId },
          select: { status: true, paymentStatus: true, fulfillmentStatus: true, updatedAt: true },
        }),
        shipments: await h.tx.shipment.findMany({ where: { id: a.id } }),
        orderEvents: await h.tx.orderEvent.count({ where: { orderId: a.orderId } }),
        emails: await h.tx.emailDispatch.count({ where: { orderId: a.orderId } }),
        payments: await h.tx.payment.count({ where: { orderId: a.orderId } }),
        shipmentEvents: await h.tx.shipmentEvent.count({ where: { shipmentId: a.id } }),
      });
      const before = await snapshot();
      await notifyLateShipments(h.tx, SETTINGS, NOW);
      await listLateShipments(h.tx, reader, SETTINGS, NOW);
      expect(await snapshot()).toEqual(before);
    });
  });

  it("nicio structură întoarsă și nicio notificare nu conține nume, email, telefon sau adresă", async () => {
    await harness(async (h) => {
      const a = await shipment(h, { status: "created", createdAt: ago(10) });
      await shipment(h, { status: "in_transit", createdAt: ago(10), provider: null });
      await notifyLateShipments(h.tx, SETTINGS, NOW);
      const rows = await listLateShipments(h.tx, reader, SETTINGS, NOW);
      const notifications = await h.tx.adminNotification.findMany({
        where: { kind: "shipment_late" },
      });
      const text = JSON.stringify({ rows, notifications }).toLowerCase();
      const order = await h.tx.order.findUniqueOrThrow({ where: { id: a.orderId } });
      for (const personal of [
        order.email.toLowerCase(),
        order.phone.replace(/\s/g, ""),
        "ion popescu",
        "popescu",
        "str. exemplu",
        "client@exemplu",
        "0722123456",
        "0722 123 456",
      ]) {
        expect(text, personal).not.toContain(personal);
      }
      for (const row of rows) {
        expect(Object.keys(row).sort()).toEqual(
          [
            "awb",
            "carrier",
            "href",
            "kind",
            "orderId",
            "orderNumber",
            "shipmentId",
            "startedAt",
            "workdaysElapsed",
          ].sort(),
        );
      }
    });
  });
});
