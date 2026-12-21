import { afterAll, describe, expect, it, vi } from "vitest";
import { getDb } from "@ecom/db";
import { ForbiddenError } from "@ecom/shared";
import type { PermissionSubject } from "../rbac/can";
import { harness } from "../test-utils/checkout-fixtures";
import { stockReport, type UnitCostReader } from "./stock-report";

/**
 * Raportul «Stoc» pe Postgres real, în tranzacție anulată (Faza 20a): aceeași definiție a stocului ca ecranul Stoc, fără să ceară
 * `inventory.read`; valoarea inventarului doar cu `reports.financial` ȘI `products.cost.view`, din costurile primite prin funcția
 * injectată (raportul nu citește costul); «cost lipsă» în loc de 0. Nu presupun seed: produsele vin din fixture-uri.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const SETTINGS = { defaultLowStockSteps: 2, defaultLeadTimeDays: 14 };
const subject = (permissions: string[]): PermissionSubject => ({
  userId: "u-test",
  email: "test@exemplu.invalid",
  roles: ["accountant"],
  permissions: new Set(["admin.access", ...permissions]),
});
const READ = subject(["reports.read"]);
const FINANCIAL = subject(["reports.read", "reports.financial"]);
const WITH_COST = subject(["reports.read", "reports.financial", "products.cost.view"]);
const COST_ONLY = subject(["reports.read", "products.cost.view"]);

describe("raportul Stoc", () => {
  it("cantitățile și filtrele «sub prag»/«epuizat»; nu cere `inventory.read`", async () => {
    await harness(async (h) => {
      const stocked = await h.product({ physical: "100" });
      const empty = await h.product({ physical: "0" });
      const all = await stockReport(h.tx, READ, { view: "all", settings: SETTINGS, all: true });
      const bySku = new Map(all.table.rows.map((r) => [r["sku"], r]));
      expect(bySku.get(stocked.sku)).toMatchObject({ physical: "100", available: "100" });
      expect(bySku.get(empty.sku)).toMatchObject({ physical: "0", available: "0" });
      expect(all.summary.outOfStock).toBeGreaterThanOrEqual(1);

      const out = await stockReport(h.tx, READ, { view: "out", settings: SETTINGS, all: true });
      expect(out.table.rows.map((r) => r["sku"])).toContain(empty.sku);
      expect(out.table.rows.map((r) => r["sku"])).not.toContain(stocked.sku);
    });
  });

  it("fără `reports.read`: interzis", async () => {
    await harness(async (h) => {
      await expect(
        stockReport(h.tx, subject(["inventory.read"]), { view: "all", settings: SETTINGS }),
      ).rejects.toBeInstanceOf(ForbiddenError);
    });
  });

  it("valoarea inventarului: doar cu ambele permisiuni; fără ele funcția de cost nu se apelează și nu există coloane de valoare", async () => {
    await harness(async (h) => {
      const stocked = await h.product({ physical: "100" });
      const noCost = await h.product({ physical: "10" });
      const unitCosts = vi.fn<UnitCostReader>(
        async (ids) =>
          new Map(ids.map((id) => [id, id === stocked.variantId ? 250 : null] as const)),
      );
      for (const who of [READ, FINANCIAL, COST_ONLY]) {
        const report = await stockReport(h.tx, who, {
          view: "all",
          settings: SETTINGS,
          unitCosts,
          all: true,
        });
        expect(report.table.columns.map((c) => c.key)).not.toContain("value");
        expect(JSON.stringify(report)).not.toContain("value");
        expect(report.summary.valueMinor).toBeUndefined();
      }
      expect(unitCosts).not.toHaveBeenCalled();

      const report = await stockReport(h.tx, WITH_COST, {
        view: "all",
        settings: SETTINGS,
        unitCosts,
        all: true,
      });
      expect(unitCosts).toHaveBeenCalledTimes(1);
      const bySku = new Map(report.table.rows.map((r) => [r["sku"], r]));
      expect(bySku.get(stocked.sku)).toMatchObject({ costState: "known", value: 25_000 }); // 250 × 100
      expect(bySku.get(noCost.sku)).toMatchObject({ costState: "missing", value: null }); // nu 0
      expect(report.summary.valueMinor).toBeGreaterThanOrEqual(25_000);
      expect(report.summary.missingCost).toBeGreaterThanOrEqual(1);
    });
  });

  it("paginarea: o pagină are cel mult `pageSize` rânduri, iar `total` numără toate rândurile potrivite", async () => {
    await harness(async (h) => {
      for (let i = 0; i < 3; i++) await h.product({ physical: "5" });
      const page = await stockReport(h.tx, READ, {
        view: "all",
        settings: SETTINGS,
        page: 1,
        pageSize: 25,
      });
      expect(page.table.rows.length).toBeLessThanOrEqual(25);
      expect(page.table.total).toBeGreaterThanOrEqual(3);
      expect(page.table.pageSize).toBe(25);
    });
  });
});
