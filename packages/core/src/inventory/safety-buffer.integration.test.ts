import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { formatQuantity, parseQuantity } from "@ecom/shared/quantity";
import type { AuditService } from "../audit/audit-service";
import { runBaseSeed } from "../seed/base-seed";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import {
  addStockProduct,
  createStockContext,
  type ProductSpec,
  type StockContext,
} from "../test-utils/stock-fixtures";
import { StockAdjustmentService } from "./stock-adjustments";
import { StockService } from "./stock-service";

/**
 * «Tamponul de siguranță» (mini-faza reparatii, C3): bucățile ținute deoparte pe un rând de stoc, scrise prin
 * `StockAdjustmentService.setSafetyBuffer`, pe baza reală (tranzacție anulată). Disponibil = fizic − angajat − rezervat −
 * tampon, niciodată sub 0; implicit 0.
 */
const db = getDb();

afterAll(async () => {
  await db.$disconnect();
});

const person = (roles: string[], permissions: string[]) =>
  ({
    userId: "u-test",
    email: "admin@exemplu.test",
    roles,
    permissions: new Set(permissions),
  }) as const;
const owner = person(["owner"], []);
const reader = person(["support"], ["admin.access", "inventory.read"]);

interface Harness {
  tx: TestTx;
  ctx: StockContext;
  service: StockService;
  admin: StockAdjustmentService;
  records: unknown[];
  product: (physical: string | null, spec?: ProductSpec) => Promise<{ id: string; sku: string }>;
  buffer: (variantId: string) => Promise<bigint | undefined>;
}

async function withStock<T>(fn: (h: Harness) => Promise<T>): Promise<T> {
  return inRolledBackTransaction(db, async (tx) => {
    await runBaseSeed(tx);
    const ctx = await createStockContext(tx, { useDefaultWarehouse: true });
    const service = new StockService({ db: tx });
    const records: unknown[] = [];
    const audit = { record: async (entry: unknown) => void records.push(entry) } as AuditService;
    return fn({
      tx,
      ctx,
      service,
      admin: new StockAdjustmentService({ stock: service, audit }),
      records,
      product: async (physical, spec = {}) => {
        const created = await addStockProduct(tx, ctx, { ...spec, variants: [{ physical }] });
        return created.variants[0]!;
      },
      buffer: async (variantId) =>
        (
          await tx.inventoryItem.findUnique({
            where: { variantId_warehouseId: { variantId, warehouseId: ctx.warehouseId } },
            select: { safetyBuffer: true },
          })
        )?.safetyBuffer,
    });
  });
}

async function code(fn: () => Promise<unknown>): Promise<string | null> {
  try {
    await fn();
    return null;
  } catch (error) {
    return (error as { code?: string }).code ?? "UNKNOWN";
  }
}

describe("tamponul de siguranță", () => {
  it("implicit 0; setat, scade disponibilul; golit, îl dă înapoi; audit doar la schimbare", async () => {
    await withStock(async ({ service, admin, product, buffer, records }) => {
      const v = await product("10");
      expect(await buffer(v.id)).toBe(0n);

      const set = await admin.setSafetyBuffer(owner, { variantId: v.id, quantity: "3" });
      expect([formatQuantity(set.before), formatQuantity(set.after)]).toEqual(["0", "3"]);
      expect(await buffer(v.id)).toBe(30_000n);
      // 10 − 3 = 7: o a opta bucată nu se poate rezerva
      const item = await service.readInventory(v.id);
      expect(formatQuantity(item!.safetyBuffer)).toBe("3");
      expect(records).toHaveLength(1);
      expect(records[0]).toMatchObject({
        action: "stock.buffer.update",
        before: { safetyBuffer: "0" },
        after: { safetyBuffer: "3" },
      });

      await admin.setSafetyBuffer(owner, { variantId: v.id, quantity: "3" });
      expect(records).toHaveLength(1);

      await admin.setSafetyBuffer(owner, { variantId: v.id, quantity: "" });
      expect(await buffer(v.id)).toBe(0n);
      expect(records).toHaveLength(2);
    });
  });

  it("tamponul se respectă la rezervare: nu se poate vinde din el", async () => {
    await withStock(async ({ service, admin, product }) => {
      const v = await product("10");
      await admin.setSafetyBuffer(owner, { variantId: v.id, quantity: "8" });
      const at = new Date(Date.now() + 900_000);
      const line = (quantity: string) => ({ variantId: v.id, quantity: parseQuantity(quantity) });
      expect(
        await code(() => service.reserve({ refType: "stock_test", refId: "a" }, [line("3")], at)),
      ).toBe("STOCK_INSUFFICIENT");
      const [outcome] = await service.reserve(
        { refType: "stock_test", refId: "b" },
        [line("2")],
        at,
      );
      expect(outcome?.outcome).toBe("reserved");
    });
  });

  it("refuză negativ, zecimale peste unitate, text ambiguu, produs negestionat și fără drept", async () => {
    await withStock(async ({ admin, product }) => {
      const v = await product("10");
      expect(
        await code(() => admin.setSafetyBuffer(owner, { variantId: v.id, quantity: "-1" })),
      ).toBe("STOCK_BUFFER_INVALID");
      expect(
        await code(() => admin.setSafetyBuffer(owner, { variantId: v.id, quantity: "1,5" })),
      ).toBe("STOCK_ADJUSTMENT_PRECISION");
      expect(
        await code(() => admin.setSafetyBuffer(owner, { variantId: v.id, quantity: "1.234" })),
      ).toBe("STOCK_ADJUSTMENT_AMBIGUOUS_QUANTITY");
      const unmanaged = await product(null, { manageStock: false });
      expect(
        await code(() => admin.setSafetyBuffer(owner, { variantId: unmanaged.id, quantity: "1" })),
      ).toBe("STOCK_NOT_MANAGED");
      expect(
        await code(() => admin.setSafetyBuffer(reader, { variantId: v.id, quantity: "1" })),
      ).toBe("AUTH_FORBIDDEN");
    });
  });
});
