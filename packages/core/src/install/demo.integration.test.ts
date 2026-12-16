import { afterAll, describe, expect, it } from "vitest";
import { getDb, type PrismaClient } from "@ecom/db";
import { AuditService } from "../audit/audit-service";
import { createPrismaAuditStore } from "../audit/prisma-store";
import { CategoryService } from "../catalog/category-service";
import { createPrismaCategoryStore } from "../catalog/category-store";
import { ProductLifecycleService } from "../catalog/product-lifecycle";
import { createPrismaProductLifecycleStore } from "../catalog/product-lifecycle-store";
import { ProductService } from "../catalog/product-service";
import { createPrismaProductStore } from "../catalog/product-store";
import { runBaseSeed } from "../seed/base-seed";
import { createPrismaSettingsStore } from "../settings/prisma-store";
import { SettingsService } from "../settings/settings-service";
import { createFakeCache } from "../test-utils/fake-cache";
import { createCustomer, createOrder } from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { createDemoData, removeDemoData, type DemoDeps } from "./demo";
import { DEMO_CATEGORIES, demoEan } from "./demo-constants";

const db = getDb();
const ADMIN = {
  userId: "admin-demo",
  email: "admin@test.invalid",
  roles: ["admin"],
  permissions: new Set(["admin.access", "products.write"]),
};

function depsOn(tx: TestTx): DemoDeps {
  const client = tx as unknown as PrismaClient;
  const audit = new AuditService(createPrismaAuditStore(client));
  const logger = { error: () => undefined, warn: () => undefined, info: () => undefined };
  return {
    db: client,
    audit,
    settings: new SettingsService(createPrismaSettingsStore(client), createFakeCache().cache),
    categories: new CategoryService({
      store: createPrismaCategoryStore(client),
      audit,
      logger: logger as never,
    }),
    products: new ProductService({
      store: createPrismaProductStore(client),
      audit,
      defaultManageStock: async () => true,
      defaultWarrantyMonths: async () => 24,
      logger: logger as never,
    }),
    lifecycle: new ProductLifecycleService({
      store: createPrismaProductLifecycleStore(client),
      products: createPrismaProductStore(client),
      audit,
      logger: logger as never,
    }),
  };
}

const TOTAL = DEMO_CATEGORIES.reduce((sum, category) => sum + category.products.length, 0);

async function withDemo<T>(fn: (tx: TestTx, deps: DemoDeps) => Promise<T>): Promise<T> {
  return inRolledBackTransaction(db, async (tx) => {
    await runBaseSeed(tx);
    await tx.setting.deleteMany({ where: { key: "install.demoData" } });
    return fn(tx, depsOn(tx));
  });
}

const demoProducts = (tx: TestTx) =>
  tx.product.findMany({
    where: { variants: { some: { sku: { startsWith: "DEMO-" } } } },
    include: { variants: true, categories: true },
  });

afterAll(async () => {
  await db.$disconnect();
});

describe("datele demo", () => {
  it("5 categorii și 20 de produse active, cu preț în bani, EAN valid, garanție și fără cost", async () => {
    expect(DEMO_CATEGORIES).toHaveLength(5);
    expect(TOTAL).toBe(20);
    expect(demoEan(1)).toMatch(/^200\d{10}$/);
    expect(demoEan(1)).toBe("2000000000015");
    await withDemo(async (tx, deps) => {
      expect(await createDemoData(deps)).toEqual({ categories: 5, products: 20 });
      const products = await demoProducts(tx);
      expect(products).toHaveLength(20);
      for (const product of products) {
        const [variant] = product.variants;
        expect(product.status).toBe("active");
        expect(product.manageStock).toBe(false);
        expect(product.stockStatus).toBe("instock");
        expect(product.categories).toHaveLength(1);
        expect(variant?.ean).toHaveLength(13);
        expect(variant?.warrantyMonths).toBe(24);
        expect(variant?.costPrice).toBeNull();
        expect(Number.isInteger(variant?.price)).toBe(true);
      }
      expect(
        await tx.inventoryItem.count({ where: { variant: { sku: { startsWith: "DEMO-" } } } }),
      ).toBe(0);
      // a doua rulare nu dublează
      expect(await createDemoData(deps)).toEqual({ categories: 0, products: 0 });
      expect(await demoProducts(tx)).toHaveLength(20);
    });
  });

  it("fără istoric se șterg toate, cu categoriile; starea demo dispare", async () => {
    await withDemo(async (tx, deps) => {
      const before = await tx.category.count();
      await createDemoData(deps);
      expect(await removeDemoData(deps, ADMIN)).toEqual({
        deletedProducts: 20,
        archivedProducts: 0,
        deletedCategories: 5,
        keptCategories: 0,
      });
      expect(await demoProducts(tx)).toHaveLength(0);
      expect(await tx.category.count()).toBe(before);
      expect(await tx.setting.count({ where: { key: "install.demoData" } })).toBe(0);
      // fără date demo, a doua ștergere nu face nimic
      expect((await removeDemoData(deps, ADMIN)).deletedProducts).toBe(0);
    });
  });

  it("un produs demo cu o comandă se arhivează, nu se șterge; categoria lui rămâne", async () => {
    await withDemo(async (tx, deps) => {
      await createDemoData(deps);
      const [ordered] = await demoProducts(tx);
      const variantId = ordered!.variants[0]!.id;
      const customer = await createCustomer(tx);
      const order = await createOrder(tx, {
        customerId: customer.id,
        email: customer.email,
        products: [{ variantId }],
      });

      expect(await removeDemoData(deps, ADMIN)).toEqual({
        deletedProducts: 19,
        archivedProducts: 1,
        deletedCategories: 4,
        keptCategories: 1,
      });
      const left = await demoProducts(tx);
      expect(left.map((product) => [product.id, product.status])).toEqual([
        [ordered!.id, "archived"],
      ]);
      const line = await tx.orderLine.findFirstOrThrow({ where: { orderId: order.id } });
      expect(line.variantId).toBe(variantId);
      const audit = await tx.auditLog.findFirst({
        where: { action: "install.demo_removed", actorId: ADMIN.userId },
      });
      expect(audit?.after).toMatchObject({ archivedProducts: 1, deletedProducts: 19 });
    });
  });

  it("un produs șters între timp de administrator nu oprește ștergerea", async () => {
    await withDemo(async (tx, deps) => {
      await createDemoData(deps);
      const [first] = await demoProducts(tx);
      await deps.lifecycle.softDelete(ADMIN, {
        ids: [first!.id],
        confirm: true,
        expectedCount: 1,
      });
      expect((await removeDemoData(deps, ADMIN)).deletedProducts).toBe(20);
    });
  });
});
