import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@ecom/db";
import { toCsv } from "../catalog/import/import-csv";
import type { PermissionSubject } from "../rbac/can";
import { NOW, harness, type Harness } from "../test-utils/checkout-fixtures";
import { prepareReportExport, type ReportExportDeps } from "./report-export";
import { resolveReportPeriod } from "./period";
import { salesReport } from "./sales-report";

/**
 * Exportul rapoartelor pe Postgres real, în tranzacție anulată (Faza 20a): conținutul unui fișier pe un set cunoscut (diacritice,
 * protecție împotriva formulelor), permisiunile, auditul ÎNAINTE de rânduri, limita de rânduri și paritatea cu raportul de pe ecran.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const TZ = "Europe/Bucharest";
const PERIOD = resolveReportPeriod({ from: "2000-03-01", to: "2000-03-31" }, TZ, NOW);
const day = (n: number) => new Date(Date.UTC(2000, 2, n, 10, 0, 0));

const subject = (permissions: string[]): PermissionSubject => ({
  userId: "u-test",
  email: "test@exemplu.invalid",
  roles: ["accountant"],
  permissions: new Set(["admin.access", ...permissions]),
});
const READ = subject(["reports.read"]);
const FINANCIAL = subject(["reports.read", "reports.financial"]);

const money = (minor: number) =>
  `${Math.trunc(minor / 100)},${String(minor % 100).padStart(2, "0")}`;
const LABELS: Record<string, string> = {
  sku: "SKU",
  title: "Produs",
  orders: "Comenzi",
  sales: "Preț",
  pieces: "Bucăți",
  period: "Perioadă",
};

function deps(over: Partial<ReportExportDeps> = {}) {
  const record = vi.fn<ReportExportDeps["audit"]["record"]>(async () => undefined);
  const value: ReportExportDeps = {
    now: NOW,
    timeZone: TZ,
    nonWorkingDates: [],
    lateAfterWorkdays: 3,
    stock: { defaultLowStockSteps: 2, defaultLeadTimeDays: 14 },
    audit: { record },
    columnLabel: (key) => LABELS[key] ?? key,
    cell: (column, cell) =>
      cell === null
        ? ""
        : column.kind === "money" && typeof cell === "number"
          ? money(cell)
          : String(cell),
    totalLabel: "Total",
    informative:
      "Informativ: nu este document fiscal; sursa de adevăr este programul de facturare.",
    ...over,
  };
  return { value, record };
}

async function order(h: Harness, placedAt: Date, title?: string) {
  h.setNow(placedAt);
  const product = await h.product();
  if (title) await h.tx.product.update({ where: { id: product.productId }, data: { title } });
  const owner = await h.fill([{ variantId: product.variantId }]);
  const placed = await h.checkout.place(
    owner,
    await h.input(owner, {
      contact: { email: `c-${randomUUID()}@exemplu.test`, phone: "0722 123 456" },
    }),
  );
  return { orderId: placed.orderId, sku: product.sku };
}

const QUERY = { de: "2000-03-01", pana: "2000-03-31" };

describe("conținutul fișierului", () => {
  it("antet în română, rânduri, total; diacriticele și protecția împotriva formulelor trec prin CSV-ul comun (UTF-16LE cu BOM, TAB)", async () => {
    await harness(async (h) => {
      const a = await order(h, day(5), "Șurub inox M8");
      const b = await order(h, day(6), '=HYPERLINK("http://x")');
      const { value, record } = deps();
      const result = await prepareReportExport(
        h.tx,
        FINANCIAL,
        "sales",
        { ...QUERY, grupare: "product" },
        value,
      );
      if (!result.ok) throw new Error(result.reason);
      expect(result.lines[0]).toEqual(["SKU", "Produs", "Comenzi", "Bucăți", "Preț"]);
      const bySku = new Map(result.lines.slice(1).map((line) => [line[0], line]));
      expect(bySku.get(a.sku)?.[1]).toBe("Șurub inox M8");
      expect(bySku.get(b.sku)?.[1]).toBe('=HYPERLINK("http://x")');
      expect(result.lines.at(-1)?.[0]).toBe("Total");
      expect(record).toHaveBeenCalledTimes(1);

      const bytes = toCsv(result.lines);
      expect([bytes[0], bytes[1]]).toEqual([0xff, 0xfe]); // BOM UTF-16LE
      const text = new TextDecoder("utf-16le").decode(bytes);
      expect(text).toContain("Șurub inox M8");
      expect(text).toContain("Preț");
      expect(text).toContain("\t"); // delimitator TAB
      expect(text).not.toContain("sep=");
      expect(text).not.toContain("Ș".normalize("NFD") + "x"); // fără corupere de cod
      // «formula» e neutralizată cu un apostrof în față
      expect(text).toContain("'=HYPERLINK");
      expect(text).not.toMatch(/(^|\t|\r\n)=HYPERLINK/);
    });
  });

  it("paritate cu ecranul: aceleași rânduri și același total ca raportul fără paginare", async () => {
    await harness(async (h) => {
      await order(h, day(5));
      await order(h, day(9));
      const screen = await salesReport(h.tx, FINANCIAL, {
        period: PERIOD,
        grouping: "county",
        timeZone: TZ,
        all: true,
      });
      const { value } = deps();
      const exported = await prepareReportExport(
        h.tx,
        FINANCIAL,
        "sales",
        { ...QUERY, grupare: "county" },
        value,
      );
      if (!exported.ok) throw new Error(exported.reason);
      expect(exported.rowCount).toBe(screen.table.rows.length);
      const totalLine = exported.lines.at(-1);
      expect(totalLine?.[0]).toBe("Total");
      expect(totalLine?.at(-1)).toBe(money(Number(screen.table.totals?.["sales"])));
    });
  });

  it("raportul de TVA poartă textul «Informativ…» și în fișier", async () => {
    await harness(async (h) => {
      const { value } = deps();
      const result = await prepareReportExport(h.tx, FINANCIAL, "vat", QUERY, value);
      if (!result.ok) throw new Error(result.reason);
      expect(result.lines.at(-1)).toEqual([value.informative]);
    });
  });
});

describe("permisiuni și audit", () => {
  it("fără permisiunea raportului nu iese niciun rând și nu se scrie nimic în audit", async () => {
    await harness(async (h) => {
      await order(h, day(5));
      const { value, record } = deps();
      for (const who of [null, subject(["orders.read"]), subject([])]) {
        expect(await prepareReportExport(h.tx, who, "sales", QUERY, value)).toEqual({
          ok: false,
          reason: "forbidden",
        });
      }
      // TVA cere `reports.financial`: `reports.read` nu ajunge
      expect(await prepareReportExport(h.tx, READ, "vat", QUERY, value)).toEqual({
        ok: false,
        reason: "forbidden",
      });
      expect(record).not.toHaveBeenCalled();
    });
  });

  it("raport necunoscut sau perioadă greșită: refuzat, fără audit", async () => {
    await harness(async (h) => {
      const { value, record } = deps();
      expect(await prepareReportExport(h.tx, FINANCIAL, "profit", QUERY, value)).toEqual({
        ok: false,
        reason: "invalid",
      });
      expect(
        await prepareReportExport(
          h.tx,
          FINANCIAL,
          "sales",
          { de: "2000-02-30", pana: "2000-03-01" },
          value,
        ),
      ).toEqual({ ok: false, reason: "invalid" });
      expect(
        await prepareReportExport(
          h.tx,
          FINANCIAL,
          "sales",
          { de: "1990-01-01", pana: "2000-03-01" },
          value,
        ),
      ).toEqual({ ok: false, reason: "invalid" });
      expect(record).not.toHaveBeenCalled();
    });
  });

  it("fără `reports.financial`, coloanele cu bani nu sunt în fișier", async () => {
    await harness(async (h) => {
      await order(h, day(5));
      const { value } = deps();
      const result = await prepareReportExport(
        h.tx,
        READ,
        "sales",
        { ...QUERY, grupare: "month" },
        value,
      );
      if (!result.ok) throw new Error(result.reason);
      expect(result.lines[0]).toEqual(["Perioadă", "Comenzi", "Bucăți"]);
      expect(JSON.stringify(result.lines)).not.toContain("Preț");
    });
  });

  it("auditul: cine, ce raport, ce filtre, câte rânduri; niciun conținut de rând", async () => {
    await harness(async (h) => {
      const a = await order(h, day(5), "Produs-Secret-Titlu");
      const { value, record } = deps();
      const result = await prepareReportExport(
        h.tx,
        FINANCIAL,
        "sales",
        { ...QUERY, grupare: "product" },
        value,
      );
      if (!result.ok) throw new Error(result.reason);
      expect(record).toHaveBeenCalledTimes(1);
      const entry = record.mock.calls[0]?.[0];
      expect(entry).toMatchObject({
        actorId: "u-test",
        action: "report.export",
        entity: "report",
        entityId: "sales",
        after: {
          report: "sales",
          filters: { de: "2000-03-01", pana: "2000-03-31", grupare: "product" },
          rows: result.rowCount,
        },
      });
      const text = JSON.stringify(entry);
      expect(text).not.toContain("Produs-Secret-Titlu");
      expect(text).not.toContain(a.sku);
    });
  });

  it("dacă auditul nu se poate scrie, nu se exportă nimic", async () => {
    await harness(async (h) => {
      await order(h, day(5));
      const { value } = deps({
        audit: { record: async () => Promise.reject(new Error("audit indisponibil")) },
      });
      await expect(prepareReportExport(h.tx, FINANCIAL, "sales", QUERY, value)).rejects.toThrow(
        "audit indisponibil",
      );
    });
  });
});

describe("limita de rânduri", () => {
  it("peste limită: `too_large`, nu se trunchiază și nu se scrie în audit; la limită trece", async () => {
    await harness(async (h) => {
      await order(h, day(5));
      await order(h, day(6));
      const rowsNeeded = (
        await salesReport(h.tx, FINANCIAL, {
          period: PERIOD,
          grouping: "product",
          timeZone: TZ,
          all: true,
        })
      ).table.rows.length;
      expect(rowsNeeded).toBeGreaterThanOrEqual(2);
      const over = deps({ maxRows: rowsNeeded - 1 });
      expect(
        await prepareReportExport(
          h.tx,
          FINANCIAL,
          "sales",
          { ...QUERY, grupare: "product" },
          over.value,
        ),
      ).toEqual({ ok: false, reason: "too_large" });
      expect(over.record).not.toHaveBeenCalled();
      const exact = deps({ maxRows: rowsNeeded });
      const ok = await prepareReportExport(
        h.tx,
        FINANCIAL,
        "sales",
        { ...QUERY, grupare: "product" },
        exact.value,
      );
      expect(ok.ok).toBe(true);
    });
  });
});
