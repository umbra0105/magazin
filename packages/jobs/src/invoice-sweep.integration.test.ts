import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import type { Worker } from "bullmq";
import type { PrismaClient } from "@ecom/db";
import { DemoInvoiceProvider } from "@ecom/integrations";
import {
  IntegrationError,
  type InvoiceProvider,
  type InvoiceRequest,
  type IssuedDocument,
} from "@ecom/shared";
import {
  InvoiceService,
  type InvoiceProviderSource,
} from "../../core/src/invoicing/invoice-service";
import { addOrderEvent, transitionOrder } from "../../core/src/orders/order-service";
import { NOW, harness, q, type Harness } from "../../core/src/test-utils/checkout-fixtures";
import type { JobLogger } from "./email-processor";
import { sweepDueInvoices } from "./invoice-jobs";
import {
  createInvoiceQueue,
  enqueueInvoice,
  startInvoiceWorker,
  type InvoiceQueue,
} from "./invoice-queue";

/**
 * Măturătorul și coada `invoices` pe Redis și Postgres REALE, cap-coadă: un document care așteaptă (furnizor neconfigurat,
 * proformă sau factură încă în emitere, «Reîncearcă» din admin) se emite singur când dispare motivul așteptării, fără să-l
 * blocheze lucrarea deja încheiată din coadă, și niciodată de două ori.
 */
const REDIS_URL = process.env["REDIS_URL"] ?? "redis://localhost:6379/1";
const logger: JobLogger = { info: () => undefined, warn: () => undefined, error: () => undefined };
const env = { NODE_ENV: "development", ECOM_DEMO_PAYMENTS: "1" };

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()?.();
});

/** Furnizorul DEMO, cu fiecare apel de emitere numărat (un document emis de două ori ar apărea de două ori aici). */
class Counting extends DemoInvoiceProvider {
  invoices: string[] = [];
  proformas: string[] = [];
  reversed: string[] = [];
  failures: Array<{ code: string; message: string }> = [];

  private boom(): void {
    const f = this.failures.shift();
    if (f) throw new IntegrationError(f.code, f.message);
  }
  override async issueInvoice(request: InvoiceRequest): Promise<IssuedDocument> {
    this.boom();
    this.invoices.push(request.idempotencyKey ?? "");
    await new Promise((r) => setTimeout(r, 5));
    return { ...(await super.issueInvoice(request)), number: randomUUID().slice(0, 12) };
  }
  override async issueProforma(request: InvoiceRequest): Promise<IssuedDocument> {
    this.boom();
    this.proformas.push(request.idempotencyKey ?? "");
    return { ...(await super.issueProforma(request)), number: randomUUID().slice(0, 12) };
  }
  override async reverseInvoice(): Promise<IssuedDocument> {
    this.reversed.push("x");
    return { ...(await super.reverseInvoice()), number: randomUUID().slice(0, 12) };
  }
}

interface Rig {
  queue: InvoiceQueue;
  /** Câte lucrări a dus la capăt lucrătorul. */
  handled: string[];
  /** Un ciclu de măturător, urmat de golirea cozii. */
  sweep(): Promise<{ recovered: number; enqueued: number }>;
  drain(): Promise<void>;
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

function rig(service: InvoiceService, db: PrismaClient): Rig {
  const queueName = `test-invoices-${randomUUID()}`;
  const queue = createInvoiceQueue(REDIS_URL, { queueName });
  queue.on("error", () => undefined);
  const handled: string[] = [];
  const worker: Worker = startInvoiceWorker({
    redisUrl: REDIS_URL,
    queueName,
    logger,
    process: async (id) => {
      // lucrările vechi, puse de testul instalării existente, nu trec prin serviciu
      if (id === "vechi-completed") return;
      if (id === "vechi-failed") throw new Error("căzut");
      await service.processById(id);
      handled.push(id);
    },
  });
  cleanups.push(async () => {
    await worker.close();
    await queue.obliterate({ force: true });
    await queue.close();
  });
  const drain = () => until(idle(queue));
  return {
    queue,
    handled,
    drain,
    async sweep() {
      const result = await sweepDueInvoices({ service, db, queue });
      await drain();
      return result;
    },
  };
}

interface Ctx extends Rig {
  h: Harness;
  provider: Counting;
  service: InvoiceService;
  clock: { now: Date };
  /** `false` = furnizorul nu e configurat (sau nu e activ). */
  configured: { value: boolean };
}

async function withSweep(fn: (c: Ctx) => Promise<void>): Promise<void> {
  await harness(
    async (h) => {
      await h.tx.setting.upsert({
        where: { key: "invoicing.provider" },
        create: { key: "invoicing.provider", group: "invoicing", value: "demo" },
        update: { value: "demo" },
      });
      const provider = new Counting({ env, now: () => NOW });
      const configured = { value: true };
      const source: InvoiceProviderSource = {
        active: async () => (configured.value ? "demo" : null),
        provider: async () => (configured.value ? (provider as InvoiceProvider) : null),
      };
      const clock = { now: new Date(NOW.getTime() + 60_000) };
      const db = h.tx as unknown as PrismaClient;
      const service = new InvoiceService({ db, source, now: () => clock.now });
      await fn({ h, provider, service, clock, configured, ...rig(service, db) });
      // lucrătorul nu mai are voie să atingă tranzacția după ce testul se încheie
      while (cleanups.length) await cleanups.pop()?.();
    },
    { settings: { cardProvider: { code: "demo", mode: "demo" } } },
  );
}

async function place(h: Harness, over: Record<string, unknown> = {}): Promise<string> {
  const product = await h.product({});
  const owner = await h.fill([{ variantId: product.variantId, quantity: q("3") }]);
  const { orderId } = await h.checkout.place(owner, await h.input(owner, over));
  return orderId;
}

const doc = (h: Harness, orderId: string, docKey: string) =>
  h.tx.invoice.findUniqueOrThrow({ where: { orderId_docKey: { orderId, docKey } } });

const later = (clock: { now: Date }, minutes = 2) => {
  clock.now = new Date(clock.now.getTime() + minutes * 60_000);
};

describe("documentele care așteaptă se emit singure", () => {
  it("furnizor neconfigurat, apoi configurat: factura se emite la următorul ciclu, o singură dată", async () => {
    await withSweep(async ({ h, provider, clock, configured, sweep, handled }) => {
      configured.value = false;
      const orderId = await place(h);
      await sweep();
      expect(await doc(h, orderId, "invoice")).toMatchObject({
        status: "queued",
        attempts: 0,
        lastErrorCode: "INVOICE_NOT_CONFIGURED",
      });
      // încă neconfigurat, câteva cicluri: se reîncearcă de fiecare dată, fără încercări numărate
      for (let i = 0; i < 3; i += 1) {
        later(clock);
        await sweep();
      }
      expect(handled).toHaveLength(4);
      expect(await doc(h, orderId, "invoice")).toMatchObject({ status: "queued", attempts: 0 });

      configured.value = true;
      later(clock);
      await sweep();
      expect(await doc(h, orderId, "invoice")).toMatchObject({ status: "issued", attempts: 1 });
      later(clock);
      await sweep();
      await sweep();
      expect(provider.invoices).toHaveLength(1);
    });
  });

  it("proforma neconfigurată și apoi configurată; factura care își așteaptă proforma pleacă după ea", async () => {
    await withSweep(async ({ h, provider, clock, sweep }) => {
      const orderId = await place(h, { paymentMethod: "bank_transfer" });
      await addOrderEvent(h.tx, orderId, { type: "payment.confirmed", message: "Plată" });
      const proforma = await doc(h, orderId, "proforma");
      // alt lucrător a preluat proforma: factura așteaptă
      await h.tx.invoice.update({
        where: { id: proforma.id },
        data: { status: "issuing", lockedAt: clock.now },
      });
      await sweep();
      expect(await doc(h, orderId, "invoice")).toMatchObject({ status: "queued", attempts: 0 });
      expect(provider.invoices).toHaveLength(0);

      await h.tx.invoice.update({
        where: { id: proforma.id },
        data: { status: "queued", lockedAt: null },
      });
      // dacă factura e luată înaintea proformei, mai așteaptă un ciclu
      later(clock);
      await sweep();
      later(clock);
      await sweep();
      expect(await doc(h, orderId, "proforma")).toMatchObject({ status: "issued" });
      expect(await doc(h, orderId, "invoice")).toMatchObject({ status: "issued" });
      expect(provider.proformas).toHaveLength(1);
      expect(provider.invoices).toHaveLength(1);
    });
  });

  it("stornoul care își așteaptă factura se emite după ea, o singură dată", async () => {
    await withSweep(async ({ h, provider, clock, service, sweep }) => {
      const orderId = await place(h);
      const invoice = await doc(h, orderId, "invoice");
      await h.tx.invoice.update({
        where: { id: invoice.id },
        data: { status: "issuing", lockedAt: clock.now },
      });
      await transitionOrder(
        h.tx,
        orderId,
        { status: "cancelled" },
        { type: "order.cancelled", message: "Anulată" },
        clock.now,
      );
      await sweep();
      expect(await doc(h, orderId, "storno:total")).toMatchObject({
        status: "queued",
        attempts: 0,
      });
      expect(provider.reversed).toHaveLength(0);

      expect(await service.processOne(invoice.id)).toBe("issued");
      later(clock);
      await sweep();
      later(clock);
      await sweep();
      expect(await doc(h, orderId, "storno:total")).toMatchObject({ status: "issued" });
      expect(provider.invoices).toHaveLength(1);
      expect(provider.reversed).toHaveLength(1);
    });
  });

  it("«Reîncearcă» din admin nu e înghițit de lucrarea încheiată a primei încercări", async () => {
    await withSweep(async ({ h, provider, service, sweep }) => {
      const orderId = await place(h);
      provider.failures = [{ code: "INVOICE_PROVIDER_TIMEOUT", message: "timp depășit" }];
      await sweep();
      const failed = await doc(h, orderId, "invoice");
      expect(failed.status).toBe("failed");
      await service.retry(failed.id, "Admin Test", true);
      await sweep();
      expect(await doc(h, orderId, "invoice")).toMatchObject({ status: "issued" });
      expect(provider.invoices).toHaveLength(1);
    });
  });

  it.each(["completed", "failed"] as const)(
    "documentul deja blocat într-o instalare existentă (lucrare «%s» rămasă în Redis) se deblochează",
    async (state) => {
      await withSweep(async ({ h, provider, queue, sweep }) => {
        const orderId = await place(h);
        const invoice = await doc(h, orderId, "invoice");
        // lucrarea veche, cu același identificator și cu opțiunile de păstrare din instalările existente
        const jobId = `invoice-${invoice.id}-0`;
        await queue.add("issue", { invoiceId: `vechi-${state}` }, { jobId });
        await until(async () => (await (await queue.getJob(jobId))?.getState()) === state);

        await sweep();
        expect(await doc(h, orderId, "invoice")).toMatchObject({ status: "issued" });
        expect(provider.invoices).toHaveLength(1);
      });
    },
  );
});

describe("coada invoices", () => {
  it("cât timp lucrarea așteaptă sau e în lucru, același document nu se pune a doua oară", async () => {
    const queueName = `test-invoices-${randomUUID()}`;
    const queue = createInvoiceQueue(REDIS_URL, { queueName });
    queue.on("error", () => undefined);
    cleanups.push(async () => {
      await queue.obliterate({ force: true });
      await queue.close();
    });
    await Promise.all(Array.from({ length: 8 }, () => enqueueInvoice(queue, "doc-1", 0)));
    expect(await queue.getWaitingCount()).toBe(1);
  });
});
