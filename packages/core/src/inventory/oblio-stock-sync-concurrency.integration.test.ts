import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { parseQuantity, type Quantity } from "@ecom/shared";
import { AuditService } from "../audit/audit-service";
import { MemoryAudit } from "../test-utils/memory-audit";
import {
  addStockProduct,
  createStockContext,
  purgeStockContext,
  purgeStockLeftovers,
  type StockContext,
} from "../test-utils/stock-fixtures";
import type { ManagementRef } from "./oblio-stock-plan";
import { OBLIO_STOCK_STATE_KEY } from "./oblio-stock-state";
import { OblioStockSync, type SyncLock } from "./oblio-stock-sync";
import { StockService } from "./stock-service";

/**
 * Citirea stocului din Oblio în timp ce comenzile rezervă și angajează pe aceleași variante, și două citiri deodată (date
 * COMISE, conexiuni separate, depozit propriu; sursă inventată).
 */
const db = getDb();
const STOCK_NAMESPACE = "obsy";
const GEST: ManagementRef = { workStation: "Sediu", management: "Concurenta" };

afterAll(async () => {
  await db.setting.deleteMany({ where: { key: OBLIO_STOCK_STATE_KEY } });
  await db.$disconnect();
});

const q = (text: string): Quantity => parseQuantity(text);

describe("citire de stoc concurentă (date comise)", () => {
  afterAll(async () => {
    await purgeStockLeftovers(db, STOCK_NAMESPACE);
  });

  async function withCommitted<T>(fn: (ctx: StockContext) => Promise<T>): Promise<T> {
    await purgeStockLeftovers(db, STOCK_NAMESPACE);
    const ctx = await createStockContext(db, { namespace: STOCK_NAMESPACE });
    try {
      return await fn(ctx);
    } finally {
      await purgeStockContext(db, ctx);
    }
  }

  const syncOf = (
    ctx: StockContext,
    skus: string[],
    quantity: string,
    now: Date,
    lock?: SyncLock,
  ) =>
    new OblioStockSync({
      db,
      warehouseId: ctx.warehouseId,
      audit: new AuditService(new MemoryAudit()),
      now: () => now,
      ...(lock && { lock }),
      settings: async () => ({ managements: [GEST], discharge: null, safetyWindowMinutes: 30 }),
      source: async () => ({
        simulated: false,
        read: async () => ({
          available: [GEST],
          products: skus.map((code) => ({
            code,
            unit: "buc",
            stock: [{ ...GEST, quantity }],
          })),
        }),
      }),
    });

  it("40 de variante citite deodată cu 40 de rezervări și 20 de angajări: fără deadlock, nimic pierdut", async () => {
    await withCommitted(async (ctx) => {
      const stock = new StockService({ db });
      const { variants } = await addStockProduct(db, ctx, {
        variants: Array.from({ length: 40 }, () => ({ physical: "10" })),
      });
      const skus = variants.map((v) => v.sku);
      const reversed = [...variants].reverse();
      const settled = await Promise.allSettled([
        syncOf(ctx, skus, "20", new Date()).run(null),
        ...variants.map((v, i) =>
          stock.reserve(
            { refType: "stock_test", refId: `${ctx.tag}-r${i}` },
            [{ variantId: v.id, warehouseId: ctx.warehouseId, quantity: q("1") }],
            new Date(Date.now() + 600_000),
          ),
        ),
        ...reversed
          .slice(0, 20)
          .map((v, i) =>
            stock.commitDirect({ refType: "stock_test", refId: `${ctx.tag}-c${i}` }, [
              { variantId: v.id, warehouseId: ctx.warehouseId, quantity: q("1") },
            ]),
          ),
      ]);
      expect(settled.flatMap((r) => (r.status === "rejected" ? [String(r.reason)] : []))).toEqual(
        [],
      );
      expect(settled[0]).toMatchObject({ value: { status: "applied" } });
      const items = await db.inventoryItem.findMany({ where: { warehouseId: ctx.warehouseId } });
      expect(items).toHaveLength(40);
      for (const row of items) {
        expect(row.physical).toBe(q("20"));
        expect(row.reserved).toBe(q("1"));
      }
      expect(items.filter((row) => row.committed === q("1"))).toHaveLength(20);
    });
  });

  it("două citiri deodată: rămâne stocul celei mai noi, fără amestec între ele", async () => {
    await withCommitted(async (ctx) => {
      const { variants } = await addStockProduct(db, ctx, {
        variants: Array.from({ length: 30 }, () => ({ physical: "1" })),
      });
      const skus = variants.map((v) => v.sku);
      const older = new Date(Date.now() - 60_000);
      const newer = new Date();
      const [a, b] = await Promise.all([
        syncOf(ctx, skus, "3", older).run(null),
        syncOf(ctx, skus, "4", newer).run(null),
      ]);
      expect(b.status).toBe("applied");
      expect(["applied", "failed"]).toContain(a.status);
      const items = await db.inventoryItem.findMany({ where: { warehouseId: ctx.warehouseId } });
      expect(items.map((row) => row.physical)).toEqual(items.map(() => q("4")));
    });
  });

  it("lacătul ocupat: a doua citire nu pornește", async () => {
    await withCommitted(async (ctx) => {
      const { variants } = await addStockProduct(db, ctx, { variants: [{ physical: "1" }] });
      let held = false;
      const lock: SyncLock = {
        acquire: async () => {
          if (held) return null;
          held = true;
          return async () => {
            held = false;
          };
        },
      };
      const run = () => syncOf(ctx, [variants[0]!.sku], "2", new Date(), lock).run(null);
      const results = await Promise.all([run(), run()]);
      expect(results.map((r) => r.status).sort()).toEqual(["applied", "busy"]);
    });
  });
});
