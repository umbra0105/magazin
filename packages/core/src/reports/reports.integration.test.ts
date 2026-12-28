import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { ForbiddenError, UnauthenticatedError } from "@ecom/shared";
import type { PermissionSubject } from "../rbac/can";
import { NOW, harness, type Harness } from "../test-utils/checkout-fixtures";
import { makeVoucher } from "../test-utils/voucher-fixtures";
import { discountsReport, customersReport, returnsReport, vatReport } from "./other-reports";
import { resolveReportPeriod } from "./period";
import { dailySales, salesReport, type SalesGrouping } from "./sales-report";
import { dashboardIndicators } from "./dashboard";
import { listInvoices } from "../invoicing/invoice-read";
import { listAdminOrders, listOrderBoard } from "../orders/admin-order-list";
import { OPEN_RETURN_STATUSES } from "../returns/return-constants";
import { listAdminReturns } from "../returns/return-read";

/**
 * Rapoartele pe Postgres real, în tranzacție anulată (Faza 20a). Nu presupun seed: comenzile vin din fixture-urile de checkout, iar
 * datele (momentul plasării, plățile, rambursările, facturile) se scriu direct, RELATIV la `NOW` (ceasul e injectat). Baza comună poate
 * avea comenzi comise de alte teste: perioada de probă e o fereastră în ANUL 2000 (în care nu există nimic real), deci totalurile sunt
 * exact ale testului; paritatea compară cu suma directă din sursă pe același filtru.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const TZ = "Europe/Bucharest";
const PERIOD = resolveReportPeriod({ from: "2000-03-01", to: "2000-03-31" }, TZ, NOW);
const DAY = 86_400_000;
const day = (n: number, hour = 10) => new Date(Date.UTC(2000, 2, n, hour, 0, 0)); // 1 martie = n 1
const OUTSIDE = new Date(Date.UTC(2000, 1, 10, 10)); // înainte de perioadă

const subject = (permissions: string[]): PermissionSubject => ({
  userId: "u-test",
  email: "test@exemplu.invalid",
  roles: ["accountant"],
  permissions: new Set(["admin.access", ...permissions]),
});
const READ = subject(["reports.read"]);
const FINANCIAL = subject(["reports.read", "reports.financial"]);
const NOBODY = subject(["orders.read"]);

async function order(
  h: Harness,
  options: { email?: string; placedAt: Date; status?: string; qty?: "minimum" } = {
    placedAt: day(5),
  },
) {
  h.setNow(options.placedAt);
  const product = await h.product();
  const owner = await h.fill([{ variantId: product.variantId }]);
  const email = options.email ?? `client-${randomUUID()}@exemplu.test`;
  const placed = await h.checkout.place(
    owner,
    await h.input(owner, { contact: { email, phone: "0722 123 456" } }),
  );
  const cancelled = options.status === "cancelled";
  if (options.status) {
    await h.tx.order.update({
      where: { id: placed.orderId },
      data: { status: options.status, ...(cancelled ? { cancelledAt: options.placedAt } : {}) },
    });
  }
  return placed.orderId;
}

async function pay(h: Harness, orderId: string, capturedAt: Date) {
  const payment = await h.tx.payment.findFirstOrThrow({ where: { orderId } });
  await h.tx.payment.update({
    where: { id: payment.id },
    data: { status: "paid", capturedAt, capturedAmountMinor: payment.amountMinor },
  });
  return payment;
}

const placedFilter = {
  status: { notIn: ["cancelled", "draft"] },
  placedAt: { gte: PERIOD.from, lt: PERIOD.to },
};

describe("Vânzări: paritate cu sursa", () => {
  it("comenzi, bucăți și vânzări = suma directă din comenzi; anulatele, ciornele și cele din afara perioadei nu intră", async () => {
    await harness(async (h) => {
      const a = await order(h, { placedAt: day(5) });
      const b = await order(h, { placedAt: day(5, 20) });
      const c = await order(h, { placedAt: day(20) });
      await order(h, { placedAt: day(6), status: "cancelled" });
      await order(h, { placedAt: day(7), status: "draft" });
      await order(h, { placedAt: OUTSIDE });
      const direct = await h.tx.order.aggregate({
        where: placedFilter,
        _count: { _all: true },
        _sum: { totalMinor: true },
      });
      const lines = await h.tx.orderLine.aggregate({
        where: { order: placedFilter },
        _sum: { quantity: true },
      });
      expect(direct._count._all).toBe(3);

      const report = await salesReport(h.tx, FINANCIAL, {
        period: PERIOD,
        grouping: "day",
        timeZone: TZ,
      });
      expect(report.summary.current.orders).toBe(direct._count._all);
      expect(report.summary.current.sales).toBe(direct._sum.totalMinor);
      expect(report.table.totals?.["sales"]).toBe(direct._sum.totalMinor);
      // suma pe zile = totalul
      expect(report.table.rows.reduce((s, r) => s + Number(r["sales"]), 0)).toBe(
        direct._sum.totalMinor,
      );
      expect(report.table.rows.reduce((s, r) => s + Number(r["orders"]), 0)).toBe(3);
      expect(report.table.rows).toHaveLength(PERIOD.days); // toate zilele, cu zero unde n-au fost comenzi
      expect(lines._sum.quantity).not.toBeNull();
      void [a, b, c];
    });
  });

  it("ziua e ziua LOCALĂ: o comandă la 22:30 UTC (01:30 la București, ora de iarnă) cade în ziua următoare", async () => {
    await harness(async (h) => {
      await order(h, { placedAt: new Date(Date.UTC(2000, 2, 5, 22, 30)) }); // 6 martie, 00:30 local (UTC+2)
      const report = await salesReport(h.tx, FINANCIAL, {
        period: PERIOD,
        grouping: "day",
        timeZone: TZ,
      });
      const row = report.table.rows.find((r) => Number(r["orders"]) === 1);
      expect(row?.["period"]).toBe("2000-03-06");
    });
  });

  it.each<SalesGrouping>(["month", "product", "category", "brand", "county"])(
    "%s: totalul = suma directă, aceeași perioadă",
    async (grouping) => {
      await harness(async (h) => {
        await order(h, { placedAt: day(5) });
        await order(h, { placedAt: day(9) });
        await order(h, { placedAt: day(6), status: "cancelled" });
        const report = await salesReport(h.tx, FINANCIAL, {
          period: PERIOD,
          grouping,
          timeZone: TZ,
        });
        const orders = await h.tx.order.aggregate({
          where: placedFilter,
          _sum: { totalMinor: true },
        });
        const lines = await h.tx.orderLine.aggregate({
          where: { order: placedFilter },
          _sum: { lineTotalMinor: true },
        });
        const expected =
          grouping === "month" || grouping === "county"
            ? orders._sum.totalMinor
            : lines._sum.lineTotalMinor;
        expect(report.table.totals?.["sales"]).toBe(expected);
        expect(report.table.rows.reduce((s, r) => s + Number(r["sales"]), 0)).toBe(expected);
      });
    },
  );

  it("județul e cel de LIVRARE, nu cel de facturare", async () => {
    await harness(async (h) => {
      let seq = 960_000 + Math.floor(Math.random() * 30_000) * 4;
      const unit = (name: string, level: number, tip: number, parentCode: number | null) =>
        h.tx.sirutaUnit.create({
          data: { code: seq++, countyCode: 97, name, parentCode, tip, level, sourceVersion: "t" },
        });
      const county = await unit("JUDEȚUL FACTURARE", 1, 40, null);
      const uat = await unit("COMUNA FACTURARE", 2, 3, county.code);
      const locality = await unit("SAT FACTURARE", 3, 22, uat.code);
      h.setNow(day(5));
      const product = await h.product();
      const owner = await h.fill([{ variantId: product.variantId }]);
      await h.checkout.place(
        owner,
        await h.input(owner, {
          billing: {
            sameAsShipping: false,
            address: {
              fullName: "Persoană Facturare",
              phone: "0722123457",
              countyCode: 97,
              localityCode: locality.code,
              street: "Str. Facturare 2",
              postalCode: "654321",
            },
          },
        }),
      );
      const report = await salesReport(h.tx, FINANCIAL, {
        period: PERIOD,
        grouping: "county",
        timeZone: TZ,
      });
      const labels = report.table.rows.map((r) => r["label"]);
      expect(labels).toContain("Test");
      expect(labels).not.toContain("Facturare");
    });
  });

  it("paginarea e pe server: o pagină are cel mult `pageSize` rânduri, iar `total` e toate rândurile", async () => {
    await harness(async (h) => {
      for (let i = 0; i < 3; i++) await order(h, { placedAt: day(5 + i) });
      const report = await salesReport(h.tx, FINANCIAL, {
        period: PERIOD,
        grouping: "product",
        timeZone: TZ,
        page: 1,
        pageSize: 25,
      });
      expect(report.table.rows.length).toBeLessThanOrEqual(25);
      expect(report.table.total).toBe(report.table.rows.length);
    });
  });
});

describe("Încasat = plăți confirmate − rambursări confirmate (două cifre separate de Vânzări)", () => {
  it("după data plății și a rambursării, nu după data comenzii", async () => {
    await harness(async (h) => {
      const a = await order(h, { placedAt: day(5) });
      const b = await order(h, { placedAt: day(6) });
      const paymentA = await pay(h, a, day(20)); // plătită mai târziu decât plasarea
      await pay(h, b, OUTSIDE); // plătită înainte de perioadă: nu intră în încasat, dar comanda e în vânzări
      const refund = Math.floor(paymentA.amountMinor / 4);
      await h.tx.refund.create({
        data: {
          paymentId: paymentA.id,
          orderId: a,
          amountMinor: refund,
          reason: "test",
          kind: "admin",
          status: "confirmed",
          idempotencyKey: `idem-${randomUUID()}`,
          confirmedAt: day(25),
        },
      });
      const report = await salesReport(h.tx, FINANCIAL, {
        period: PERIOD,
        grouping: "month",
        timeZone: TZ,
      });
      expect(report.summary.current.collected).toBe(paymentA.amountMinor - refund);
      expect(report.summary.current.sales).toBeGreaterThan(report.summary.current.collected ?? 0);
      const paidDirect = await h.tx.payment.aggregate({
        where: {
          capturedAt: { gte: PERIOD.from, lt: PERIOD.to },
          status: { in: ["paid", "refunded"] },
        },
        _sum: { amountMinor: true },
      });
      const refundDirect = await h.tx.refund.aggregate({
        where: { status: "confirmed", confirmedAt: { gte: PERIOD.from, lt: PERIOD.to } },
        _sum: { amountMinor: true },
      });
      expect(report.summary.current.collected).toBe(
        (paidDirect._sum.amountMinor ?? 0) - (refundDirect._sum.amountMinor ?? 0),
      );
    });
  });

  it("o rambursare neconfirmată (cerută sau eșuată) nu scade din încasat", async () => {
    await harness(async (h) => {
      const a = await order(h, { placedAt: day(5) });
      const payment = await pay(h, a, day(6));
      for (const status of ["requested", "failed", "manual_required"]) {
        await h.tx.refund.create({
          data: {
            paymentId: payment.id,
            orderId: a,
            amountMinor: 100,
            reason: "test",
            kind: "admin",
            status,
            idempotencyKey: `idem-${randomUUID()}`,
          },
        });
      }
      const report = await salesReport(h.tx, FINANCIAL, {
        period: PERIOD,
        grouping: "month",
        timeZone: TZ,
      });
      expect(report.summary.current.collected).toBe(payment.amountMinor);
    });
  });
});

describe("variația față de perioada anterioară", () => {
  it("perioada anterioară 0 → variația `null` (nu 0% și nu ∞); altfel în zecimi de procent", async () => {
    await harness(async (h) => {
      await order(h, { placedAt: day(5) });
      const report = await salesReport(h.tx, FINANCIAL, {
        period: PERIOD,
        grouping: "month",
        timeZone: TZ,
      });
      expect(report.summary.previous.orders).toBe(0);
      expect(report.summary.variation.orders).toBeNull();
      expect(report.summary.variation.sales).toBeNull();
      expect(report.summary.variation.average).toBeNull();

      await order(h, { placedAt: new Date(Date.UTC(2000, 1, 10)) }); // în perioada anterioară (1–31 martie → 30 ian–29 feb)
      const after = await salesReport(h.tx, FINANCIAL, {
        period: PERIOD,
        grouping: "month",
        timeZone: TZ,
      });
      expect(after.summary.previous.orders).toBe(1);
      expect(after.summary.variation.orders).toBe(0); // 1 față de 1: 0,0%
    });
  });
});

describe("permisiuni: ce ajunge efectiv la client", () => {
  it("fără `reports.financial`, coloanele și cifrele cu bani nu există în rezultat (nu doar ascunse)", async () => {
    await harness(async (h) => {
      const a = await order(h, { placedAt: day(5) });
      await pay(h, a, day(5));
      for (const grouping of ["day", "month", "product", "category", "brand", "county"] as const) {
        const report = await salesReport(h.tx, READ, { period: PERIOD, grouping, timeZone: TZ });
        const text = JSON.stringify(report);
        expect(
          report.table.columns.some((c) => c.financial),
          grouping,
        ).toBe(false);
        expect(
          report.table.columns.map((c) => c.key),
          grouping,
        ).not.toContain("sales");
        expect(
          report.table.columns.map((c) => c.key),
          grouping,
        ).not.toContain("collected");
        for (const key of ["sales", "collected", "average"]) {
          expect(text, `${grouping}:${key}`).not.toContain(`"${key}"`);
        }
        expect(report.summary.current.orders).toBe(1);
      }
    });
  });

  it("cu `reports.financial` cifrele cu bani există", async () => {
    await harness(async (h) => {
      await order(h, { placedAt: day(5) });
      const report = await salesReport(h.tx, FINANCIAL, {
        period: PERIOD,
        grouping: "month",
        timeZone: TZ,
      });
      expect(report.table.columns.map((c) => c.key)).toEqual(
        expect.arrayContaining(["sales", "collected"]),
      );
      expect(report.summary.current.sales).toBeGreaterThan(0);
    });
  });

  it("fără `reports.read` sau fără utilizator: nicio interogare, eroare tipată", async () => {
    await harness(async (h) => {
      const input = { period: PERIOD, grouping: "day" as const, timeZone: TZ };
      await expect(salesReport(h.tx, null, input)).rejects.toBeInstanceOf(UnauthenticatedError);
      await expect(salesReport(h.tx, NOBODY, input)).rejects.toBeInstanceOf(ForbiddenError);
      await expect(customersReport(h.tx, NOBODY, { period: PERIOD })).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(
        returnsReport(h.tx, NOBODY, { period: PERIOD, grouping: "reason" }),
      ).rejects.toBeInstanceOf(ForbiddenError);
      await expect(discountsReport(h.tx, NOBODY, { period: PERIOD })).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(vatReport(h.tx, NOBODY, { period: PERIOD })).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      // TVA cere `reports.financial`: `reports.read` nu ajunge
      await expect(vatReport(h.tx, READ, { period: PERIOD })).rejects.toBeInstanceOf(
        ForbiddenError,
      );
      await expect(dailySales(h.tx, READ, PERIOD, TZ)).rejects.toBeInstanceOf(ForbiddenError);
    });
  });
});

describe("număr FIX de interogări", () => {
  /** Numără interogările trimise prin `$queryRaw` și prin delegatele modelelor, fără să schimbe rezultatul. */
  function counting(client: Harness["tx"]) {
    let count = 0;
    const wrap = <T extends object>(target: T): T =>
      new Proxy(target, {
        get(inner, prop, receiver) {
          const value = Reflect.get(inner, prop, receiver) as unknown;
          if (typeof value === "function") {
            return (...args: unknown[]) => {
              count++;
              return (value as (...a: unknown[]) => unknown).apply(inner, args);
            };
          }
          if (
            value &&
            typeof value === "object" &&
            typeof prop === "string" &&
            !prop.startsWith("$")
          ) {
            return wrap(value as object);
          }
          return value;
        },
      });
    const proxy = new Proxy(client, {
      get(inner, prop, receiver) {
        if (prop === "$queryRaw") {
          return (...args: unknown[]) => {
            count++;
            return (inner.$queryRaw as (...a: unknown[]) => unknown)(...args);
          };
        }
        const value = Reflect.get(inner, prop, receiver) as unknown;
        if (
          value &&
          typeof value === "object" &&
          typeof prop === "string" &&
          !prop.startsWith("$")
        ) {
          return wrap(value as object);
        }
        return typeof value === "function"
          ? (value as (...a: unknown[]) => unknown).bind(inner)
          : value;
      },
    });
    return { client: proxy as Harness["tx"], total: () => count };
  }

  it("aceleași interogări cu 1 comandă și cu 8: nu depinde de numărul de rânduri", async () => {
    await harness(async (h) => {
      const measure = async () => {
        const counter = counting(h.tx);
        const periodArg = { period: PERIOD, timeZone: TZ };
        for (const grouping of [
          "day",
          "month",
          "product",
          "category",
          "brand",
          "county",
        ] as const) {
          await salesReport(counter.client, FINANCIAL, { ...periodArg, grouping });
        }
        await customersReport(counter.client, FINANCIAL, { period: PERIOD });
        await returnsReport(counter.client, FINANCIAL, { period: PERIOD, grouping: "reason" });
        await discountsReport(counter.client, FINANCIAL, { period: PERIOD });
        await vatReport(counter.client, FINANCIAL, { period: PERIOD });
        return counter.total();
      };
      await order(h, { placedAt: day(5) });
      const few = await measure();
      for (let i = 0; i < 7; i++) await order(h, { placedAt: day(6 + i) });
      const many = await measure();
      expect(many).toBe(few);
      expect(few).toBeGreaterThan(0);
    });
  });

  it("«Acasă» și tabla de comenzi: aceleași interogări cu 1 comandă și cu 8, fără câte una pe comandă", async () => {
    await harness(async (h) => {
      const everything = subject([
        "orders.read",
        "payments.view",
        "returns.view",
        "shipping.read",
        "invoices.read",
        "contact.read",
        "reviews.read",
        "reports.read",
        "reports.financial",
      ]);
      const measure = async () => {
        const dashboard = counting(h.tx);
        await dashboardIndicators(dashboard.client, everything, {
          now: NOW,
          timeZone: TZ,
          late: { timeZone: TZ, nonWorkingDates: [], lateAfterWorkdays: 2 },
          features: { reviews: true },
        });
        const board = counting(h.tx);
        await listOrderBoard(board.client, {}, { pii: true });
        return { dashboard: dashboard.total(), board: board.total() };
      };
      await order(h, { placedAt: day(5) });
      const few = await measure();
      for (let i = 0; i < 7; i++) await order(h, { placedAt: day(6 + i) });
      const many = await measure();
      expect(many).toEqual(few);
      expect(few.board).toBeGreaterThan(0);
      expect(few.dashboard).toBeGreaterThan(0);
    });
  }, 60_000);
});

describe("Clienți: noi și recurenți, doar agregate", () => {
  it("nou = prima comandă în perioadă; recurent = a comandat și înainte; comenzile se atribuie segmentului", async () => {
    await harness(async (h) => {
      const newcomer = `nou-${randomUUID()}@exemplu.test`;
      const returning = `vechi-${randomUUID()}@exemplu.test`;
      await order(h, { email: newcomer, placedAt: day(5) });
      await order(h, { email: newcomer, placedAt: day(12) }); // aceeași persoană, încă nouă în perioadă
      await order(h, { email: returning, placedAt: OUTSIDE });
      await order(h, { email: returning, placedAt: day(8) });
      await order(h, { email: returning, placedAt: day(9), status: "cancelled" }); // anulata nu contează
      const table = await customersReport(h.tx, FINANCIAL, { period: PERIOD });
      const bySegment = new Map(table.rows.map((r) => [r["segment"], r]));
      expect(bySegment.get("new")).toMatchObject({ customers: 1, orders: 2 });
      expect(bySegment.get("returning")).toMatchObject({ customers: 1, orders: 1 });
      expect(table.totals).toMatchObject({ customers: 2, orders: 3 });
      const direct = await h.tx.order.aggregate({
        where: placedFilter,
        _sum: { totalMinor: true },
      });
      expect(table.totals?.["sales"]).toBe(direct._sum.totalMinor);
    });
  });

  it("fără `reports.financial`: doar numere, fără sume și fără medie", async () => {
    await harness(async (h) => {
      await order(h, { placedAt: day(5) });
      const table = await customersReport(h.tx, READ, { period: PERIOD });
      expect(table.columns.map((c) => c.key)).toEqual(["segment", "customers", "orders"]);
      expect(JSON.stringify(table)).not.toContain("sales");
    });
  });
});

describe("TVA de raportat: sumele stocate pe facturi", () => {
  async function invoice(
    h: Harness,
    orderId: string,
    options: {
      kind?: string;
      status?: string;
      simulated?: boolean;
      issuedAt?: Date;
      parentId?: string;
      lines: Array<{ kind: string; net: number; tax: number; bps: number }>;
    },
  ) {
    const lines = options.lines.map((l) => ({ ...l, total: l.net + l.tax }));
    const sign = (kind: string) =>
      kind === "discount" || kind === "voucher" || kind === "refund_offset" ? -1 : 1;
    const total = lines.reduce((s, l) => s + sign(l.kind) * l.total, 0);
    const tax = lines.reduce((s, l) => s + sign(l.kind) * l.tax, 0);
    const created = await h.tx.invoice.create({
      data: {
        orderId,
        kind: options.kind ?? "invoice",
        docKey:
          (options.kind ?? "invoice") === "storno"
            ? `storno:${randomUUID()}`
            : (options.kind ?? "invoice"),
        ...(options.parentId ? { parentId: options.parentId } : {}),
        status: options.status ?? "issued",
        simulated: options.simulated ?? false,
        totalMinor: total,
        taxMinor: tax,
        ...((options.status ?? "issued") === "issued"
          ? {
              provider: "smartbill",
              series: "TST",
              number: String(Math.floor(Math.random() * 1e9)),
              providerRef: `ref-${randomUUID()}`,
              issuedAt: options.issuedAt ?? day(10),
            }
          : {}),
      },
    });
    const orderLine = await h.tx.orderLine.findFirstOrThrow({ where: { orderId } });
    await h.tx.invoiceLine.createMany({
      data: lines.map((l, i) => ({
        invoiceId: created.id,
        ...(l.kind === "shipping" || l.kind === "refund" || l.kind === "refund_offset"
          ? {}
          : { orderLineId: orderLine.id, ...(l.kind === "product" ? { sku: orderLine.sku } : {}) }),
        position: i + 1,
        kind: l.kind,
        title: `linie ${i + 1}`,
        unitName: "buc",
        quantityTicks: 10_000n,
        unitPriceMinor: l.total,
        lineTotalMinor: l.total,
        netMinor: l.net,
        taxMinor: l.tax,
        taxRateBps: l.bps,
      })),
    });
    return created;
  }

  it("pe cotă, cu stornourile scăzute, rândurile de reducere scăzute; proformele, ciornele și documentele SIMULATE nu intră", async () => {
    await harness(async (h) => {
      const a = await order(h, { placedAt: day(5) });
      const parent = await invoice(h, a, {
        lines: [
          { kind: "product", net: 10_000, tax: 2_100, bps: 2100 },
          { kind: "shipping", net: 1_000, tax: 210, bps: 2100 },
          { kind: "product", net: 5_000, tax: 450, bps: 900 },
          { kind: "discount", net: 500, tax: 105, bps: 2100 },
        ],
      });
      await invoice(h, a, {
        kind: "storno",
        parentId: parent.id,
        issuedAt: day(15),
        lines: [{ kind: "product", net: 2_000, tax: 420, bps: 2100 }],
      });
      // nu intră (fiecare pe altă comandă: o comandă are un singur document pe tip):
      const junk = { lines: [{ kind: "product", net: 9_999, tax: 1, bps: 2100 }] };
      await invoice(h, await order(h, { placedAt: day(6) }), { ...junk, kind: "proforma" });
      await invoice(h, await order(h, { placedAt: day(7) }), { ...junk, status: "queued" });
      await invoice(h, await order(h, { placedAt: day(8) }), { ...junk, simulated: true });
      await invoice(h, await order(h, { placedAt: day(9) }), { ...junk, issuedAt: OUTSIDE });

      const report = await vatReport(h.tx, FINANCIAL, { period: PERIOD });
      const byRate = new Map(report.table.rows.map((r) => [r["rate"], r]));
      // 21%: 10.000 + 1.000 − 500 − 2.000 (storno) = 8.500 bază; TVA 2.100 + 210 − 105 − 420 = 1.785
      expect(byRate.get("21%")).toMatchObject({ base: 8_500, vat: 1_785, total: 10_285 });
      expect(byRate.get("9%")).toMatchObject({ base: 5_000, vat: 450, total: 5_450 });
      expect(report.documents).toEqual({ invoices: 1, stornos: 1 });
      // paritate: TVA pe cote = TVA din antetele facturilor, la ban
      expect(report.table.totals?.["vat"]).toBe(report.documentTaxMinor);
      expect(report.documentTaxMinor).toBe(2_100 + 210 + 450 - 105 - 420);
    });
  });

  it("rambursarea parțială și stornoul de rest: banii deja stornați nu se scad a doua oară", async () => {
    await harness(async (h) => {
      const a = await order(h, { placedAt: day(5) });
      const parent = await invoice(h, a, {
        lines: [{ kind: "product", net: 10_000, tax: 2_100, bps: 2100 }],
      });
      const storno = { kind: "storno", parentId: parent.id, issuedAt: day(15) };
      await invoice(h, a, {
        ...storno,
        lines: [{ kind: "refund", net: 1_000, tax: 210, bps: 2100 }],
      });
      await invoice(h, a, {
        ...storno,
        lines: [
          { kind: "product", net: 10_000, tax: 2_100, bps: 2100 },
          { kind: "refund_offset", net: 1_000, tax: 210, bps: 2100 },
        ],
      });
      const report = await vatReport(h.tx, FINANCIAL, { period: PERIOD });
      // factura stornată integral: nimic de raportat
      expect(report.table.rows[0]).toMatchObject({ base: 0, vat: 0, total: 0 });
      expect(report.documentTaxMinor).toBe(0);
    });
  });
});

describe("Retururi și cupoane: numai agregate, fără coduri", () => {
  it("cupoane pe NUME, voucherele pe tip; niciun cod în rezultat", async () => {
    await harness(async (h) => {
      const voucher = await makeVoucher(h.tx, 5_000);
      const code = `COD-${randomUUID().slice(0, 8)}`.toUpperCase().replace(/[^A-Z0-9-]/g, "");
      const discount = await h.tx.discount.create({
        data: { code, name: "Reducere de test", type: "percent", percentBps: 1000 },
      });
      const a = await order(h, { placedAt: day(5) });
      await h.tx.discountUsage.create({
        data: {
          discountId: discount.id,
          orderId: a,
          customerKey: "k",
          code,
          type: "percent",
          percentBps: 1000,
          discountMinor: 1_000,
          shippingDiscountMinor: 0,
        },
      });
      const b = await order(h, { placedAt: day(6) });
      await h.tx.discountUsage.create({
        data: {
          discountId: discount.id,
          orderId: b,
          customerKey: "k2",
          code,
          type: "percent",
          percentBps: 1000,
          discountMinor: 5_000,
          shippingDiscountMinor: 0,
          status: "released",
          releasedAt: new Date(),
        },
      });
      const now = new Date();
      const period = resolveReportPeriod(
        {
          from: new Date(now.getTime() - 2 * DAY).toISOString().slice(0, 10),
          to: new Date(now.getTime() + 2 * DAY).toISOString().slice(0, 10),
        },
        "UTC",
        now,
      );
      const report = await discountsReport(h.tx, FINANCIAL, { period });
      const aroundNow = resolveReportPeriod({ from: "2030-06-14", to: "2030-06-16" }, TZ, NOW);
      const vouchersReport = await discountsReport(h.tx, FINANCIAL, { period: aroundNow });
      const mine = report.discounts.rows.find((r) => r["name"] === "Reducere de test");
      expect(mine).toMatchObject({ uses: 1, amount: 1_000 });
      expect(vouchersReport.vouchers.rows.map((r) => r["type"])).toContain("issue");
      const text = JSON.stringify([report, vouchersReport]);
      expect(text).not.toContain(code);
      expect(text).not.toContain(voucher.code);
      expect(text).not.toContain("COD-");

      const without = await discountsReport(h.tx, READ, { period });
      expect(without.discounts.columns.map((c) => c.key)).toEqual(["name", "type", "uses"]);
      expect(JSON.stringify(without)).not.toContain('"amount"');
    });
  });

  it("retururile: număr pe motiv și pe stare în perioadă, valoarea doar cu `reports.financial`", async () => {
    await harness(async (h) => {
      const user = await h.tx.user.create({
        data: { id: `u-${randomUUID()}`, name: "Test", email: `r-${randomUUID()}@exemplu.test` },
      });
      const makeReturn = async (
        placedAt: Date,
        requestedAt: Date,
        reason: string,
        line?: number,
      ) => {
        const orderId = await order(h, { placedAt });
        const orderLine = await h.tx.orderLine.findFirstOrThrow({ where: { orderId } });
        const request = await h.tx.returnRequest.create({
          data: { orderId, userId: user.id, clientKey: randomUUID(), requestedAt },
        });
        await h.tx.returnItem.create({
          data: {
            returnId: request.id,
            orderLineId: orderLine.id,
            requestedQty: orderLine.quantity,
            reasonCode: reason,
            ...(line === undefined
              ? {}
              : {
                  refundLineMinor: line,
                  acceptedQty: orderLine.quantity,
                  condition: "as_new",
                  resellable: true,
                }),
          },
        });
        return request.id;
      };
      await makeReturn(day(2), day(5), "changed_mind", 1_500);
      await makeReturn(day(3), day(6), "changed_mind", 2_500);
      await makeReturn(day(4), day(7), "defective");
      await makeReturn(day(2), OUTSIDE, "defective", 9_999); // cerut înainte de perioadă: nu intră

      const byReason = await returnsReport(h.tx, FINANCIAL, { period: PERIOD, grouping: "reason" });
      const reasons = new Map(byReason.rows.map((r) => [r["label"], r]));
      expect(reasons.get("changed_mind")).toMatchObject({ returns: 2, items: 2, value: 4_000 });
      expect(reasons.get("defective")).toMatchObject({ returns: 1, items: 1, value: 0 });
      expect(byReason.totals).toMatchObject({ returns: 3, items: 3 });

      const byStatus = await returnsReport(h.tx, FINANCIAL, { period: PERIOD, grouping: "status" });
      expect(byStatus.rows).toHaveLength(1);
      expect(byStatus.rows[0]).toMatchObject({ label: "requested", returns: 3, items: 3 });

      const direct = await h.tx.returnRequest.count({
        where: { requestedAt: { gte: PERIOD.from, lt: PERIOD.to } },
      });
      expect(byReason.totals?.["returns"]).toBe(direct);

      const readOnly = await returnsReport(h.tx, READ, { period: PERIOD, grouping: "reason" });
      expect(readOnly.columns.map((c) => c.key)).toEqual(["label", "returns", "items"]);
      expect(JSON.stringify(readOnly)).not.toContain("value");
    });
  });
});

describe("fără date personale", () => {
  it("nicio structură de raport nu conține emailul, telefonul, numele sau adresa din comandă", async () => {
    await harness(async (h) => {
      const email = `secret-${randomUUID()}@exemplu.test`;
      const a = await order(h, { email, placedAt: day(5) });
      await pay(h, a, day(5));
      const outputs: unknown[] = [];
      for (const grouping of ["day", "month", "product", "category", "brand", "county"] as const) {
        outputs.push(
          await salesReport(h.tx, FINANCIAL, { period: PERIOD, grouping, timeZone: TZ }),
        );
      }
      outputs.push(await customersReport(h.tx, FINANCIAL, { period: PERIOD }));
      outputs.push(await returnsReport(h.tx, FINANCIAL, { period: PERIOD, grouping: "reason" }));
      outputs.push(await discountsReport(h.tx, FINANCIAL, { period: PERIOD }));
      outputs.push(await vatReport(h.tx, FINANCIAL, { period: PERIOD }));
      const dashboard = await dashboardIndicators(h.tx, FINANCIAL, {
        now: NOW,
        timeZone: TZ,
        late: { timeZone: TZ, nonWorkingDates: [], lateAfterWorkdays: 3 },
      });
      outputs.push(dashboard);
      const text = JSON.stringify(outputs, (_k, v) =>
        typeof v === "bigint" ? v.toString() : v,
      ).toLowerCase();
      for (const personal of [
        email,
        "ion popescu",
        "popescu",
        "str. exemplu",
        "0722123456",
        "0722 123 456",
        "client@exemplu",
      ]) {
        expect(text, personal).not.toContain(personal.toLowerCase());
      }
    });
  });
});

describe("Panou: indicatori", () => {
  it("cardurile apar doar cu permisiunea sursei; cele cu bani doar cu `reports.financial`", async () => {
    await harness(async (h) => {
      const late = { timeZone: TZ, nonWorkingDates: [], lateAfterWorkdays: 3 };
      const none = await dashboardIndicators(h.tx, subject([]), { now: NOW, timeZone: TZ, late });
      expect(Object.keys(none).sort()).toEqual(["periods"]);
      // cine vede comenzile primește doar coada lor, fără sume
      const orders = await dashboardIndicators(h.tx, NOBODY, { now: NOW, timeZone: TZ, late });
      expect(Object.keys(orders).sort()).toEqual(["orders", "periods"]);
      expect(orders.orders?.ok && orders.orders.value.pendingTotalMinor).toBeUndefined();

      const read = await dashboardIndicators(h.tx, READ, { now: NOW, timeZone: TZ, late });
      expect(Object.keys(read).sort()).toEqual(["lateShipments", "periods", "sales", "sales30"]);
      const read30 = read.sales30;
      expect(read30?.ok && JSON.stringify(read30.value)).not.toContain("sales");
      expect(read.chart).toBeUndefined();
      const readSales = read.sales;
      expect(readSales?.ok && JSON.stringify(readSales.value)).not.toContain("sales");

      const fin = await dashboardIndicators(h.tx, FINANCIAL, { now: NOW, timeZone: TZ, late });
      expect(fin.chart?.ok).toBe(true);
      // perioadele: cardurile pe 7 zile, graficul pe 30; linia punctată = cele 30 de zile DINAINTE
      expect([fin.periods.cards.days, fin.periods.chart.days]).toEqual([7, 30]);
      if (fin.chart?.ok) {
        expect(fin.chart.value.current).toHaveLength(30);
        expect(fin.chart.value.previous).toHaveLength(30);
        expect(
          (fin.chart.value.previous.at(-1)?.day ?? "") < (fin.chart.value.current[0]?.day ?? ""),
        ).toBe(true);
      }
      expect(fin.sales?.ok && fin.sales.value.current.sales).toBeDefined();

      const all = await dashboardIndicators(
        h.tx,
        subject([
          "reports.read",
          "reports.financial",
          "payments.read",
          "returns.view",
          "invoices.read",
        ]),
        { now: NOW, timeZone: TZ, late },
      );
      expect(Object.keys(all).sort()).toEqual([
        "chart",
        "invoiceProblems",
        "lateShipments",
        "openReturns",
        "paymentsAttention",
        "periods",
        "sales",
        "sales30",
      ]);
    });
  });

  it("mesajele și recenziile apar doar cu drept de citire; recenziile și doar cu funcția pornită", async () => {
    await harness(async (h) => {
      const late = { timeZone: TZ, nonWorkingDates: [], lateAfterWorkdays: 3 };
      const reader = subject(["contact.read", "reviews.read"]);
      const off = await dashboardIndicators(h.tx, reader, { now: NOW, timeZone: TZ, late });
      expect(Object.keys(off).sort()).toEqual(["contactNew", "periods"]);
      const on = await dashboardIndicators(h.tx, reader, {
        now: NOW,
        timeZone: TZ,
        late,
        features: { reviews: true },
      });
      expect(Object.keys(on).sort()).toEqual(["contactNew", "periods", "reviewsPending"]);
    });
  });

  it("fiecare cifră e egală cu lista spre care duce", async () => {
    await harness(async (h) => {
      const late = { timeZone: TZ, nonWorkingDates: [], lateAfterWorkdays: 3 };
      const all = subject([
        "orders.read",
        "reports.read",
        "reports.financial",
        "contact.read",
        "returns.view",
        "invoices.read",
      ]);
      const before = await dashboardIndicators(h.tx, all, { now: NOW, timeZone: TZ, late });
      // două de procesat (cea veche contează pentru «cea mai veche»), una în așteptarea plății, una la furnizor
      const old = await order(h, { placedAt: day(2) });
      await order(h, { placedAt: day(6) });
      const waiting = await order(h, { placedAt: day(7), status: "pending" });
      await h.tx.order.update({
        where: { id: old },
        data: { supplierMarkedAt: day(3), supplierMarkedBy: "test@exemplu.invalid" },
      });
      await h.tx.contactMessage.create({
        data: {
          name: "Ana Probă",
          email: "ana@exemplu.invalid",
          message: "Întrebare de probă",
          consentAt: day(1),
          consentTextVersion: "v1",
        },
      });
      const after = await dashboardIndicators(h.tx, all, { now: NOW, timeZone: TZ, late });
      if (!after.orders?.ok || !before.orders?.ok) throw new Error("fără cardul comenzilor");
      const queue = after.orders.value;
      expect(queue.toProcess - before.orders.value.toProcess).toBe(2);
      expect(queue.paymentPending - before.orders.value.paymentPending).toBe(1);
      expect(queue.supplier - before.orders.value.supplier).toBe(1);

      const list = (view: "to_process" | "payment_pending" | "attention" | "supplier") =>
        listAdminOrders(h.tx, { view, sort: "placed_asc", pageSize: 100 }, { pii: false });
      const toProcess = await list("to_process");
      expect(queue.toProcess).toBe(toProcess.total);
      expect(queue.oldestToProcessAt).toEqual(toProcess.rows[0]?.placedAt);
      const pending = await list("payment_pending");
      expect(queue.paymentPending).toBe(pending.total);
      expect(pending.rows.map((row) => row.id)).toContain(waiting);
      const sum = await h.tx.order.aggregate({
        where: { status: "pending", paymentStatus: "pending" },
        _sum: { totalMinor: true },
      });
      expect(queue.pendingTotalMinor).toBe(sum._sum.totalMinor ?? 0);
      expect(queue.attention).toBe((await list("attention")).total);
      expect(queue.supplier).toBe((await list("supplier")).total);

      expect(after.contactNew).toEqual({
        ok: true,
        value: await h.tx.contactMessage.count({ where: { status: "new" } }),
      });
      const returns = await listAdminReturns(h.tx, { statuses: OPEN_RETURN_STATUSES });
      expect(after.openReturns).toEqual({ ok: true, value: returns.total });
      const invoices = await listInvoices(h.tx, { attention: true });
      expect(after.invoiceProblems).toEqual({ ok: true, value: invoices.total });
    });
  });

  it("un card care nu se poate încărca nu strică Panoul", async () => {
    await harness(async (h) => {
      const broken = new Proxy(h.tx, {
        get(target, prop, receiver) {
          if (prop === "returnRequest") throw new Error("pică cardul");
          return Reflect.get(target, prop, receiver) as unknown;
        },
      }) as Harness["tx"];
      const result = await dashboardIndicators(broken, subject(["reports.read", "returns.view"]), {
        now: NOW,
        timeZone: TZ,
        late: { timeZone: TZ, nonWorkingDates: [], lateAfterWorkdays: 3 },
      });
      expect(result.openReturns).toEqual({ ok: false });
      expect(result.sales?.ok).toBe(true);
    });
  });
});
