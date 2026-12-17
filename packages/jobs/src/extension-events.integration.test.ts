import { afterAll, afterEach, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import {
  EVENT_SCHEMAS,
  installExtensions,
  resetExtensionsForTests,
  type EventRegistration,
} from "@ecom/extensions";
import { readSystemValue, writeSystemValue } from "../../core/src/system/state";
import { harness, q, type Harness } from "../../core/src/test-utils/checkout-fixtures";
import {
  buildExtensionPayload,
  processExtensionJob,
  sweepExtensionEvents,
  type ExtensionJobData,
} from "./extension-events";

/**
 * Evenimentele extensiilor (Faza 19) pe Postgres real, în tranzacție anulată: ce se predă extensiilor, cursorul, plafonul și
 * izolarea. Dovada centrală: handlerele care aruncă, agață sau sunt lente NU schimbă comanda, plata, stocul sau rezervările.
 */
const db = getDb();
afterAll(() => db.$disconnect());
afterEach(() => resetExtensionsForTests());

const LAG = 30_000;
/** Rândurile din test se creează cu ceasul bazei (acum); ceasul sweep-ului e puțin în viitor, ca ele să fie «mai vechi» decât fereastra. */
const later = () => new Date(Date.now() + 60_000);
const ALL = new Set(["order.placed", "order.paid", "order.shipped"] as const);

async function placed(h: Harness) {
  const product = await h.product({ physical: "100" });
  const owner = await h.fill([{ variantId: product.variantId, quantity: q("1") }]);
  const input = await h.input(owner, { paymentMethod: "cod" });
  return h.checkout.place(owner, input);
}

async function setCursor(h: Harness, at: Date, id = "") {
  await writeSystemValue(h.tx, "extensionsCursor", { at: at.toISOString(), id });
}

function collect() {
  const jobs: ExtensionJobData[] = [];
  return { jobs, enqueue: async (job: ExtensionJobData) => void jobs.push(job) };
}

describe("cursorul și ce se trimite", () => {
  it("prima rulare doar fixează cursorul: istoricul comenzilor NU se retrimite extensiilor", async () => {
    await harness(async (h) => {
      // baza de test comună poate avea deja un cursor (lăsat de worker-ul serverului E2E): pornesc de la «niciunul»
      await h.tx.setting.deleteMany({ where: { key: "system.extensionsCursor" } });
      await placed(h);
      const sink = collect();
      const result = await sweepExtensionEvents(h.tx, {
        now: later(),
        lagMs: LAG,
        limit: 50,
        wanted: ALL,
        enqueue: sink.enqueue,
      });
      expect(result.initialized).toBe(true);
      expect(sink.jobs).toEqual([]);
      expect(await readSystemValue(h.tx, "extensionsCursor")).not.toBeNull();
    });
  });

  it("după cursor: «comandă plasată» ajunge o singură dată, cu cursorul avansat", async () => {
    await harness(async (h) => {
      await setCursor(h, new Date(Date.now() - 60_000));
      const { orderId } = await placed(h);
      const sink = collect();
      const run = () =>
        sweepExtensionEvents(h.tx, {
          now: later(),
          lagMs: LAG,
          limit: 50,
          wanted: ALL,
          enqueue: sink.enqueue,
        });
      await run();
      const event = await h.tx.orderEvent.findFirstOrThrow({
        where: { orderId, type: "order.placed" },
      });
      expect(sink.jobs).toEqual([{ orderEventId: event.id, name: "order.placed" }]);
      await run();
      expect(sink.jobs).toHaveLength(1);
    });
  });

  it("un rând mai tânăr decât fereastra de siguranță încă nu se trimite", async () => {
    await harness(async (h) => {
      await setCursor(h, new Date(Date.now() - 60_000));
      await placed(h);
      const sink = collect();
      await sweepExtensionEvents(h.tx, {
        now: new Date(),
        lagMs: LAG,
        limit: 50,
        wanted: ALL,
        enqueue: sink.enqueue,
      });
      expect(sink.jobs).toEqual([]);
    });
  });

  it("«plată confirmată» și «expediată» se mapează; alte tipuri (notă, anulare) nu se trimit niciodată", async () => {
    await harness(async (h) => {
      await setCursor(h, new Date(Date.now() - 60_000));
      const { orderId } = await placed(h);
      for (const type of [
        "payment.confirmed",
        "order.shipped",
        "order.note",
        "order.cancelled",
        "payment.failed",
      ]) {
        await h.tx.orderEvent.create({ data: { orderId, type, message: "x" } });
      }
      const sink = collect();
      await sweepExtensionEvents(h.tx, {
        now: later(),
        lagMs: LAG,
        limit: 50,
        wanted: ALL,
        enqueue: sink.enqueue,
      });
      expect(sink.jobs.map((job) => job.name).sort()).toEqual([
        "order.paid",
        "order.placed",
        "order.shipped",
      ]);
    });
  });

  it("se trimit doar evenimentele pe care cineva le ascultă, dar cursorul avansă peste cele neascultate", async () => {
    await harness(async (h) => {
      await setCursor(h, new Date(Date.now() - 60_000));
      await placed(h);
      const sink = collect();
      await sweepExtensionEvents(h.tx, {
        now: later(),
        lagMs: LAG,
        limit: 50,
        wanted: new Set(["order.paid"] as const),
        enqueue: sink.enqueue,
      });
      expect(sink.jobs).toEqual([]);
      const cursor = await readSystemValue(h.tx, "extensionsCursor");
      expect(new Date(cursor?.at ?? 0).getTime()).toBeGreaterThan(Date.now());
    });
  });

  it("plafonul pe rulare: restul vine la rularea următoare, fără pierderi și fără dubluri (și la aceeași secundă)", async () => {
    await harness(async (h) => {
      await setCursor(h, new Date(Date.now() - 60_000));
      const { orderId } = await placed(h);
      const sameInstant = new Date(Date.now() - 5_000);
      for (const id of ["evt-a", "evt-b", "evt-c"]) {
        await h.tx.orderEvent.create({
          data: { id, orderId, type: "order.shipped", message: "x", createdAt: sameInstant },
        });
      }
      const sink = collect();
      const run = () =>
        sweepExtensionEvents(h.tx, {
          now: later(),
          lagMs: LAG,
          limit: 2,
          wanted: ALL,
          enqueue: sink.enqueue,
        });
      for (let i = 0; i < 6; i += 1) await run();
      const shipped = sink.jobs
        .filter((job) => job.name === "order.shipped")
        .map((job) => job.orderEventId);
      expect(shipped.sort()).toEqual(["evt-a", "evt-b", "evt-c"]);
      expect(new Set(sink.jobs.map((job) => job.orderEventId)).size).toBe(sink.jobs.length);
    });
  });

  it("dacă punerea în coadă pică la mijloc, cursorul se oprește la ultimul trimis (nimic nu se pierde)", async () => {
    await harness(async (h) => {
      await setCursor(h, new Date(Date.now() - 60_000));
      const { orderId } = await placed(h);
      await h.tx.orderEvent.create({
        data: { id: "evt-1", orderId, type: "order.shipped", message: "x" },
      });
      await h.tx.orderEvent.create({
        data: { id: "evt-2", orderId, type: "order.shipped", message: "x" },
      });
      const seen: string[] = [];
      await expect(
        sweepExtensionEvents(h.tx, {
          now: later(),
          lagMs: LAG,
          limit: 50,
          wanted: ALL,
          enqueue: async (job) => {
            if (seen.length === 1) throw new Error("coadă indisponibilă");
            seen.push(job.orderEventId);
          },
        }),
      ).rejects.toThrow("coadă indisponibilă");
      const sink = collect();
      await sweepExtensionEvents(h.tx, {
        now: later(),
        lagMs: LAG,
        limit: 50,
        wanted: ALL,
        enqueue: sink.enqueue,
      });
      // primul rând (comanda plasată) fusese trimis; cel care a eșuat și următorul vin acum, o singură dată
      const first = await h.tx.orderEvent.findFirstOrThrow({
        where: { orderId, type: "order.placed" },
      });
      expect(seen).toEqual([first.id]);
      expect(sink.jobs.map((job) => job.orderEventId)).toEqual(["evt-1", "evt-2"]);
    });
  });
});

describe("ce primește extensia (schema strictă, fără secrete)", () => {
  it("«comandă plasată»: exact câmpurile schemei; emailul doar aici, niciun cost sau secret", async () => {
    await harness(async (h) => {
      const { orderId } = await placed(h);
      const order = await h.tx.order.findUniqueOrThrow({ where: { id: orderId } });
      const event = await h.tx.orderEvent.findFirstOrThrow({
        where: { orderId, type: "order.placed" },
      });
      const payload = await buildExtensionPayload(h.tx, {
        orderEventId: event.id,
        name: "order.placed",
      });
      expect(payload).toEqual({
        eventId: event.id,
        orderId,
        orderNumber: order.number,
        occurredAt: event.createdAt.toISOString(),
        currency: order.currency,
        totalMinor: order.totalMinor,
        email: order.email,
      });
      expect(EVENT_SCHEMAS["order.placed"].safeParse(payload).success).toBe(true);
      const text = JSON.stringify(payload).toLowerCase();
      for (const forbidden of [
        "costprice",
        "costnet",
        "password",
        "token",
        "apikey",
        "secret",
        "iban",
        "card",
      ]) {
        expect(text).not.toContain(forbidden);
      }
    });
  });

  it("«plată confirmată» și «expediată»: fără email, fără sume", async () => {
    await harness(async (h) => {
      const { orderId } = await placed(h);
      const paid = await h.tx.orderEvent.create({
        data: { orderId, type: "payment.confirmed", message: "x" },
      });
      const payload = await buildExtensionPayload(h.tx, {
        orderEventId: paid.id,
        name: "order.paid",
      });
      expect(Object.keys(payload ?? {}).sort()).toEqual([
        "eventId",
        "occurredAt",
        "orderId",
        "orderNumber",
      ]);
    });
  });

  it("un rând care nu mai există (sau nu se potrivește tipului) nu dă payload", async () => {
    await harness(async (h) => {
      const { orderId } = await placed(h);
      expect(
        await buildExtensionPayload(h.tx, { orderEventId: "nu-exista", name: "order.placed" }),
      ).toBeNull();
      const note = await h.tx.orderEvent.create({
        data: { orderId, type: "order.note", message: "x" },
      });
      expect(
        await buildExtensionPayload(h.tx, { orderEventId: note.id, name: "order.placed" }),
      ).toBeNull();
    });
  });
});

function install(entries: { extension: string; handler: EventRegistration["handler"] }[]) {
  installExtensions(
    {
      mode: "active",
      dir: "/x",
      loadedAt: new Date().toISOString(),
      coreVersion: "0.1.0",
      loaded: [],
      disabled: [],
      ui: { overrides: [], blocks: [] },
    },
    { events: entries.map((entry) => ({ ...entry, name: "order.placed" as const })), filters: [] },
  );
}

async function snapshot(h: Harness, orderId: string) {
  const order = await h.tx.order.findUniqueOrThrow({
    where: { id: orderId },
    include: { lines: true },
  });
  return JSON.stringify(
    {
      order,
      events: await h.tx.orderEvent.count({ where: { orderId } }),
      payments: await h.tx.payment.findMany({ where: { orderId }, orderBy: { id: "asc" } }),
      reservations: await h.tx.stockReservation.findMany({ orderBy: { id: "asc" } }),
      inventory: await h.tx.inventoryItem.findMany({ orderBy: { id: "asc" } }),
      movements: await h.tx.stockMovement.count(),
      emails: await h.tx.emailDispatch.count({ where: { orderId } }),
    },
    (_key, value: unknown) => (typeof value === "bigint" ? value.toString() : value),
  );
}

describe("izolarea: extensiile nu pot schimba comanda, plata sau stocul", () => {
  it("un handler care aruncă, unul care agață și unul lent: comanda, plățile, stocul și rezervările rămân identice", async () => {
    await harness(async (h) => {
      const { orderId } = await placed(h);
      const event = await h.tx.orderEvent.findFirstOrThrow({
        where: { orderId, type: "order.placed" },
      });
      const before = await snapshot(h, orderId);
      let slowDone = false;
      install([
        { extension: "arunca", handler: () => Promise.reject(new Error("boom")) },
        { extension: "agata", handler: () => new Promise(() => undefined) },
        {
          extension: "lent",
          handler: () =>
            new Promise((resolve) =>
              setTimeout(() => {
                slowDone = true;
                resolve(undefined);
              }, 30),
            ),
        },
      ]);
      const result = await processExtensionJob(
        h.tx,
        { orderEventId: event.id, name: "order.placed" },
        { timeoutMs: 100 },
      );
      expect(result.results.map((entry) => [entry.extension, entry.outcome])).toEqual([
        ["arunca", "error"],
        ["agata", "timeout"],
        ["lent", "ok"],
      ]);
      expect(slowDone).toBe(true);
      expect(await snapshot(h, orderId)).toBe(before);
    });
  });

  it("un handler care încearcă să schimbe payload-ul nu schimbă nimic din baza de date", async () => {
    await harness(async (h) => {
      const { orderId } = await placed(h);
      const event = await h.tx.orderEvent.findFirstOrThrow({
        where: { orderId, type: "order.placed" },
      });
      const before = await snapshot(h, orderId);
      install([
        {
          extension: "mutator",
          handler: (payload) => {
            try {
              (payload as { totalMinor: number }).totalMinor = 0;
            } catch {
              // înghețat
            }
          },
        },
      ]);
      await processExtensionJob(h.tx, { orderEventId: event.id, name: "order.placed" });
      expect(await snapshot(h, orderId)).toBe(before);
    });
  });

  it("fără nicio extensie, procesarea unui job nu face nimic (nici nu citește comanda)", async () => {
    await harness(async (h) => {
      const { orderId } = await placed(h);
      const event = await h.tx.orderEvent.findFirstOrThrow({
        where: { orderId, type: "order.placed" },
      });
      const result = await processExtensionJob(h.tx, {
        orderEventId: event.id,
        name: "order.placed",
      });
      expect(result).toEqual({ delivered: 0, skipped: null, results: [] });
    });
  });
});
