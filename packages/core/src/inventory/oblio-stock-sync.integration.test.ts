import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { parseQuantity, type Quantity } from "@ecom/shared";
import type { OblioProduct } from "@ecom/integrations";
import { AuditService } from "../audit/audit-service";
import { runBaseSeed } from "../seed/base-seed";
import { MemoryAudit } from "../test-utils/memory-audit";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import {
  addStockProduct,
  createStockContext,
  type ProductSpec,
  type StockContext,
} from "../test-utils/stock-fixtures";
import type { ManagementRef } from "./oblio-stock-plan";
import { readOblioStockState } from "./oblio-stock-state";
import {
  OblioStockSync,
  type OblioStockSource,
  type OblioStockSyncSettings,
} from "./oblio-stock-sync";
import { StockService } from "./stock-service";

/**
 * Sincronizarea stocului din Oblio pe baza reală, în tranzacție anulată, cu o sursă INVENTATĂ (niciun apel în afară). Testul nu
 * presupune seed și nici baza goală; ora curentă e fixată în 2099, ca nicio poză comisă de alte teste să nu fie mai nouă.
 */
const db = getDb();

afterAll(async () => {
  await db.$disconnect();
});

const q = (text: string): Quantity => parseQuantity(text);
const NOW = new Date("2099-01-01T12:00:00Z");
const minutes = (base: Date, n: number): Date => new Date(base.getTime() + n * 60_000);
const GEST: ManagementRef = { workStation: "Sediu", management: "Magazin" };
const actor = { userId: "user-owner", email: "owner@test.invalid" };

const item = (sku: string, quantity: string): OblioProduct => ({
  code: sku,
  unit: "buc",
  stock: [{ ...GEST, quantity }],
});

interface Harness {
  tx: TestTx;
  ctx: StockContext;
  audit: MemoryAudit;
  stock: StockService;
  clock: { now: Date };
  product: (spec?: ProductSpec) => Promise<{ id: string; sku: string }>;
  source: {
    products: OblioProduct[];
    available: ManagementRef[];
    fail: Error | null;
    /** Ce se întâmplă în timp ce se citește */
    during: (() => Promise<void>) | null;
    configured: boolean;
  };
  settings: OblioStockSyncSettings;
  sync: OblioStockSync;
  item: (variantId: string) => Promise<{ physical: bigint; committed: bigint }>;
  snapshots: () => Promise<number>;
}

async function withSync<T>(fn: (h: Harness) => Promise<T>): Promise<T> {
  return inRolledBackTransaction(db, async (tx) => {
    await runBaseSeed(tx);
    const ctx = await createStockContext(tx, { useDefaultWarehouse: true });
    const audit = new MemoryAudit();
    const clock = { now: NOW };
    const source: Harness["source"] = {
      products: [],
      available: [GEST],
      fail: null,
      during: null,
      configured: true,
    };
    const settings: OblioStockSyncSettings = {
      managements: [GEST],
      discharge: GEST,
      safetyWindowMinutes: 30,
    };
    const port: OblioStockSource = {
      simulated: false,
      read: async () => {
        await source.during?.();
        if (source.fail) throw source.fail;
        return { products: source.products, available: source.available };
      },
    };
    const sync = new OblioStockSync({
      db: tx,
      audit: new AuditService(audit),
      settings: async () => settings,
      source: async () => (source.configured ? port : null),
      now: () => clock.now,
    });
    const stock = new StockService({ db: tx, now: () => clock.now });
    return fn({
      tx,
      ctx,
      audit,
      stock,
      clock,
      source,
      settings,
      sync,
      product: async (spec) => {
        const created = await addStockProduct(tx, ctx, spec);
        return { id: created.variants[0]!.id, sku: created.variants[0]!.sku };
      },
      item: async (variantId) => {
        const row = await tx.inventoryItem.findFirstOrThrow({
          where: { variantId, warehouseId: ctx.warehouseId },
        });
        return { physical: row.physical, committed: row.committed };
      },
      snapshots: () => tx.stockSnapshot.count({ where: { source: "api" } }),
    });
  });
}

describe("o citire reușită", () => {
  it("aplică stocul citit, ține produsul lipsă neschimbat și spune de ce", async () => {
    await withSync(async (h) => {
      const present = await h.product({ variants: [{ physical: "5" }] });
      const absent = await h.product({ variants: [{ physical: "7" }] });
      h.source.products = [item(present.sku, "12")];

      const result = await h.sync.run(actor);
      expect(result).toMatchObject({ status: "applied" });
      expect((await h.item(present.id)).physical).toBe(q("12"));
      expect((await h.item(absent.id)).physical).toBe(q("7"));

      const state = await readOblioStockState(h.tx);
      expect(state?.error).toBeNull();
      expect(state?.success?.takenAt).toBe(NOW.toISOString());
      expect(state?.success?.missing.find((m) => m.variantId === absent.id)).toMatchObject({
        reason: "not_in_oblio",
        current: "7",
      });
      expect(state?.success?.dischargeable[present.id]).toBe(q("12").toString());
      expect(h.audit.rows.map((r) => r.action)).toContain("stock.sync.apply");
    });
  });

  it("factura de dinaintea citirii e oglindită; cea de după rămâne angajată (o bucată se scade o dată)", async () => {
    await withSync(async (h) => {
      const product = await h.product({ variants: [{ physical: "10" }] });
      const before = { refType: "stock_test", refId: `${h.ctx.tag}-before` };
      const during = { refType: "stock_test", refId: `${h.ctx.tag}-during` };
      const line = [{ variantId: product.id, warehouseId: h.ctx.warehouseId, quantity: q("1") }];
      h.clock.now = minutes(NOW, -120);
      await h.stock.commitDirect(before, line);
      await h.stock.commitDirect(during, line);
      await h.stock.markInvoiced(before, minutes(NOW, -60));
      h.clock.now = NOW;
      h.source.products = [item(product.sku, "9")];
      // facturată în timp ce se citea: Oblio poate să nu o fi văzut
      h.source.during = async () => {
        await h.stock.markInvoiced(during, minutes(NOW, 1));
      };

      expect(await h.sync.run(null)).toMatchObject({ status: "applied", mirrored: 1 });
      expect(await h.item(product.id)).toEqual({ physical: q("9"), committed: q("1") });
    });
  });
});

describe("o citire care nu poate fi folosită nu schimbă nimic", () => {
  it("eșecul citirii păstrează stocul și ultima reușită, cu eroarea la vedere", async () => {
    await withSync(async (h) => {
      const product = await h.product({ variants: [{ physical: "5" }] });
      h.source.products = [item(product.sku, "8")];
      await h.sync.run(null);
      h.clock.now = minutes(NOW, 15);
      h.source.fail = new Error("conexiune: parola=secret");

      expect(await h.sync.run(null)).toEqual({
        status: "failed",
        message: "Citirea stocului a eșuat",
      });
      expect((await h.item(product.id)).physical).toBe(q("8"));
      expect(await h.snapshots()).toBe(1);
      const state = await readOblioStockState(h.tx);
      expect(state?.attemptAt).toBe(minutes(NOW, 15).toISOString());
      expect(state?.error).toBe("Citirea stocului a eșuat");
      expect(state?.success?.takenAt).toBe(NOW.toISOString());
    });
  });

  it("o gestiune aleasă care nu mai există în cont oprește citirea", async () => {
    await withSync(async (h) => {
      const product = await h.product({ variants: [{ physical: "5" }] });
      h.source.products = [item(product.sku, "0")];
      h.source.available = [{ workStation: "Sediu", management: "Alta" }];
      expect(await h.sync.run(actor)).toMatchObject({ status: "failed" });
      expect((await h.item(product.id)).physical).toBe(q("5"));
      expect(await h.snapshots()).toBe(0);
    });
  });

  it("o citire mai veche decât una aplicată e refuzată ÎNTREAGĂ", async () => {
    await withSync(async (h) => {
      const first = await h.product({ variants: [{ physical: "5" }] });
      const second = await h.product({ variants: [{ physical: "5" }] });
      h.source.products = [item(second.sku, "6")];
      await h.sync.run(null);
      h.clock.now = minutes(NOW, -10);
      h.source.products = [item(first.sku, "1"), item(second.sku, "1")];
      expect(await h.sync.run(null)).toMatchObject({ status: "failed" });
      expect((await h.item(first.id)).physical).toBe(q("5"));
      expect((await h.item(second.id)).physical).toBe(q("6"));
    });
  });

  it("fără cont sau fără gestiuni alese nu se citește nimic", async () => {
    await withSync(async (h) => {
      h.source.configured = false;
      expect(await h.sync.run(actor)).toEqual({ status: "not_configured" });
      h.source.configured = true;
      h.settings.managements = [];
      expect(await h.sync.run(actor)).toEqual({ status: "not_configured" });
      expect(await h.snapshots()).toBe(0);
      expect(await readOblioStockState(h.tx)).toBeNull();
    });
  });

  it("jurnalul are prima cădere, nu fiecare reîncercare automată", async () => {
    await withSync(async (h) => {
      h.source.fail = new Error("x");
      await h.sync.run(null);
      h.clock.now = minutes(NOW, 15);
      await h.sync.run(null);
      expect(h.audit.rows.filter((r) => r.action === "stock.sync.apply")).toHaveLength(1);
    });
  });
});
