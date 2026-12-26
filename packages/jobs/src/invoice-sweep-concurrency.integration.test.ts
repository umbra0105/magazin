import { randomUUID } from "node:crypto";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { DemoInvoiceProvider } from "@ecom/integrations";
import type { InvoiceProvider, InvoiceRequest, IssuedDocument } from "@ecom/shared";
import {
  InvoiceService,
  type InvoiceProviderSource,
} from "../../core/src/invoicing/invoice-service";
import { scheduleOrderInvoices } from "../../core/src/invoicing/invoice-schedule";
import type { JobLogger } from "./email-processor";
import { sweepDueInvoices } from "./invoice-jobs";
import { createInvoiceQueue, startInvoiceWorker, type InvoiceQueue } from "./invoice-queue";

/**
 * Trei «procese» (fiecare cu măturătorul, coada și lucrătorul lui) pe Redis și Postgres REALE, cu date COMISE și conexiuni
 * separate: documentele care așteaptă furnizorul se emit, fiecare, exact o dată. Fișier propriu (datele comise nu se amestecă
 * cu testele în tranzacție anulată); ce se creează aici se șterge la sfârșit.
 */
const REDIS_URL = process.env["REDIS_URL"] ?? "redis://localhost:6379/1";
const logger: JobLogger = { info: () => undefined, warn: () => undefined, error: () => undefined };
const env = { NODE_ENV: "development", ECOM_DEMO_PAYMENTS: "1" };
const pool = getDb();

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()?.();
});

/** Furnizorul DEMO, cu fiecare apel de emitere numărat (un document emis de două ori ar apărea de două ori aici). */
class Counting extends DemoInvoiceProvider {
  invoices: string[] = [];
  override async issueInvoice(request: InvoiceRequest): Promise<IssuedDocument> {
    this.invoices.push(request.idempotencyKey ?? "");
    await new Promise((r) => setTimeout(r, 5));
    return { ...(await super.issueInvoice(request)), number: randomUUID().slice(0, 12) };
  }
}

async function until(condition: () => Promise<boolean>, ms = 8_000): Promise<void> {
  const end = Date.now() + ms;
  while (!(await condition())) {
    if (Date.now() > end) throw new Error("timp depășit la așteptare");
    await new Promise((r) => setTimeout(r, 20));
  }
}

const idle = (queue: InvoiceQueue) => async () => {
  const c = await queue.getJobCounts("waiting", "active", "delayed", "prioritized");
  return Object.values(c).every((n) => n === 0);
};

const committed: {
  orderIds: string[];
  sirutaCodes: number[];
  channelId: string | null;
  settingExisted: boolean | null;
} = { orderIds: [], sirutaCodes: [], channelId: null, settingExisted: null };

/** O singură localitate de probă, comisă, cu coduri proprii acestui fișier. */
async function committedGeo(): Promise<{ county: number; locality: number }> {
  const [county, locality] = [971_001, 971_002];
  if (committed.sirutaCodes.length === 0) {
    await pool.sirutaUnit.createMany({
      data: [
        { code: county, countyCode: 97, name: "JUDEȚ TEST", tip: 40, level: 1, sourceVersion: "t" },
        {
          code: locality,
          countyCode: 97,
          name: "ORAȘ TEST",
          parentCode: county,
          tip: 3,
          level: 2,
          sourceVersion: "t",
        },
      ],
      skipDuplicates: true,
    });
    committed.sirutaCodes.push(locality, county);
  }
  return { county, locality };
}

afterAll(async () => {
  // documentele de aici sunt simulate sau neemise, deci triggerul permite ștergerea lor
  await pool.invoice.deleteMany({ where: { orderId: { in: committed.orderIds } } });
  await pool.order.deleteMany({ where: { id: { in: committed.orderIds } } });
  if (committed.channelId)
    await pool.salesChannel.delete({ where: { id: committed.channelId } }).catch(() => undefined);
  for (const code of committed.sirutaCodes) await pool.sirutaUnit.deleteMany({ where: { code } });
  if (committed.settingExisted === false)
    await pool.setting.deleteMany({ where: { key: "invoicing.provider" } });
  await pool.$disconnect();
});

async function committedOrder(): Promise<string> {
  if (committed.settingExisted === null) {
    const existing = await pool.setting.findUnique({ where: { key: "invoicing.provider" } });
    committed.settingExisted = existing !== null;
    await pool.setting.upsert({
      where: { key: "invoicing.provider" },
      create: { key: "invoicing.provider", group: "invoicing", value: "demo" },
      update: { value: "demo" },
    });
  }
  committed.channelId ??= (
    await pool.salesChannel.create({
      data: { code: `inv_sw_${randomUUID().slice(0, 8)}`, name: "Canal test măturător" },
    })
  ).id;
  const geo = await committedGeo();
  const order = await pool.order.create({
    data: {
      number: `INVSW-${randomUUID().slice(0, 10)}`,
      channelId: committed.channelId,
      email: "client@exemplu.invalid",
      phone: "0722000000",
      subtotalMinor: 10_000,
      shippingMinor: 0,
      taxMinor: 1_736,
      totalMinor: 10_000,
      taxRateBps: 2100,
      shippingMethodCode: "pickup",
      shippingSnapshot: { kind: "pickup" },
      paymentMethod: "cod",
      termsAcceptedAt: new Date(),
      termsConsentText: "Sunt de acord",
      termsConsentVersion: "t",
      idempotencyKey: randomUUID(),
      lines: {
        create: {
          sku: "INVSW-1",
          title: "Produs test",
          quantity: 10_000n,
          unitSymbol: "buc",
          unitDecimals: 0,
          unitPriceMinor: 10_000,
          lineTotalMinor: 10_000,
          netMinor: 8_264,
          taxMinor: 1_736,
          taxRateBps: 2100,
          stockState: "in_stock",
          shippingClass: "standard",
          productSnapshot: {},
        },
      },
      addresses: {
        create: {
          kind: "billing",
          fullName: "Client Test",
          phone: "0722000000",
          countySirutaCode: geo.county,
          countyName: "Județ Test",
          localitySirutaCode: geo.locality,
          localityName: "Oraș Test",
          street: "Strada Test 1",
          postalCode: "000000",
        },
      },
    },
  });
  committed.orderIds.push(order.id);
  return order.id;
}

describe("trei procese, fiecare cu măturătorul și lucrătorul lui, pe aceeași coadă", () => {
  it("așteaptă furnizorul, apoi emit fiecare document exact o dată", async () => {
    const orderIds: string[] = [];
    for (let i = 0; i < 6; i += 1) {
      const orderId = await committedOrder();
      orderIds.push(orderId);
      await pool.$transaction((tx) =>
        scheduleOrderInvoices(tx, orderId, { id: randomUUID(), type: "order.placed" }),
      );
    }
    const mine = new Set(
      (await pool.invoice.findMany({ where: { orderId: { in: orderIds } } })).map((d) => d.id),
    );
    expect(mine.size).toBe(6);

    const provider = new Counting({ env });
    const configured = { value: false };
    const source: InvoiceProviderSource = {
      active: async () => (configured.value ? "demo" : null),
      provider: async () => (configured.value ? (provider as InvoiceProvider) : null),
    };
    const clock = { now: new Date() };
    const queueName = `test-invoices-${randomUUID()}`;
    const processes = [0, 1, 2].map(() => {
      const service = new InvoiceService({ db: pool, source, now: () => clock.now });
      // numai documentele acestui test (baza de test e comună)
      const scoped = {
        recoverStale: () => Promise.resolve(0),
        listDueIds: async () => (await service.listDueIds(200)).filter((id) => mine.has(id)),
      };
      const queue = createInvoiceQueue(REDIS_URL, { queueName });
      queue.on("error", () => undefined);
      const worker = startInvoiceWorker({
        redisUrl: REDIS_URL,
        queueName,
        logger,
        process: async (id) => {
          await service.processById(id);
        },
      });
      cleanups.push(async () => {
        await worker.close();
        await queue.close();
      });
      return { scoped, queue };
    });
    const first = processes[0]!.queue;
    cleanups.push(async () => {
      await first.obliterate({ force: true });
    });

    const round = async () => {
      await Promise.all(
        processes.map((p) => sweepDueInvoices({ service: p.scoped, db: pool, queue: p.queue })),
      );
      await until(idle(first));
      clock.now = new Date(clock.now.getTime() + 2 * 60_000);
    };
    for (let i = 0; i < 3; i += 1) await round();
    expect(provider.invoices).toHaveLength(0);
    configured.value = true;
    for (let i = 0; i < 4; i += 1) await round();

    const rows = await pool.invoice.findMany({ where: { id: { in: [...mine] } } });
    expect(rows.map((r) => [r.status, r.attempts])).toEqual(rows.map(() => ["issued", 1]));
    expect([...provider.invoices].sort()).toEqual([...mine].sort());
  });
});
