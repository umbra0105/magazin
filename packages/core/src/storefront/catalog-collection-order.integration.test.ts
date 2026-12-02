import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import { runBaseSeed } from "../seed/base-seed";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { CatalogReader, type CatalogSettings, type ListingScope } from "./catalog-reader";
import type { ListingSort } from "./listing-query";

/**
 * Ordinea unei colecții în vitrină (Faza 16c, decizia utilizatorului, 2026-12-02): la sortarea implicită «Recomandate»,
 * întâi poziția produsului în colecție, apoi ordinea de dinainte (`sortOrder`, cea mai recentă publicare, id). Celelalte
 * sortări și celelalte liste nu citesc poziția. O colecție cu toate pozițiile 0 arată exact ca înainte.
 */

const db = getDb();
afterAll(() => db.$disconnect());

const storage = new LocalStorageDriver({
  rootDir: "unused-in-test",
  appUrl: "https://magazin.test",
  signingKey: deriveSigningKey(Buffer.alloc(32, 9).toString("base64")),
});
const NOW = new Date("2030-06-15T12:00:00Z");
const daysBefore = (days: number): Date => new Date(NOW.getTime() - days * 86_400_000);
const uid = (): string => randomUUID().slice(0, 8);
const settings: CatalogSettings = {
  showSalePricing: false,
  productsPerPage: 24,
  lowStockSteps: 2,
  defaultLeadTimeDays: 14,
};

interface Fixture {
  reader: CatalogReader;
  tx: TestTx;
  collectionId: string;
  categoryPath: string;
  /** `last`: `sortOrder` 1; `older` și `newer`: `sortOrder` 0, publicate acum 20, respectiv 2 zile. */
  last: string;
  older: string;
  newer: string;
}

async function withCollection<T>(fn: (fixture: Fixture) => Promise<T>): Promise<T> {
  return inRolledBackTransaction(db, async (tx) => {
    await runBaseSeed(tx);
    const slug = `ord-${uid()}`;
    const category = await tx.category.create({ data: { slug, name: slug, path: slug, depth: 0 } });
    const collection = await tx.collection.create({
      data: { slug: `col-${uid()}`, name: "Ordine" },
    });
    const make = async (title: string, price: number, sortOrder: number, publishedAt: Date) => {
      const product = await tx.product.create({
        data: {
          slug: `p-${uid()}`,
          title,
          status: "active",
          manageStock: false,
          sortOrder,
          publishedAt,
          variants: { create: { sku: `SKU-${uid()}`, price, isDefault: true } },
          categories: { create: { categoryId: category.id, isPrimary: true } },
        },
      });
      await tx.collectionProduct.create({
        data: { collectionId: collection.id, productId: product.id },
      });
      return product.id;
    };
    const last = await make("Alfa", 30000, 1, daysBefore(1));
    const older = await make("Beta", 10000, 0, daysBefore(20));
    const newer = await make("Gama", 20000, 0, daysBefore(2));
    return fn({
      reader: new CatalogReader({ db: tx, storage, now: () => NOW }),
      tx,
      collectionId: collection.id,
      categoryPath: category.path,
      last,
      older,
      newer,
    });
  });
}

const order = async (
  reader: CatalogReader,
  scope: ListingScope,
  sort: ListingSort = "recommended",
): Promise<string[]> =>
  (await reader.listProducts(scope, { sort, offset: 0, limit: 50 }, settings)).items.map(
    (item) => item.id,
  );

async function setPositions(
  { tx, collectionId }: Fixture,
  positions: Record<string, number>,
): Promise<void> {
  for (const [productId, position] of Object.entries(positions)) {
    await tx.collectionProduct.update({
      where: { collectionId_productId: { collectionId, productId } },
      data: { position },
    });
  }
}

describe("ordinea unei colecții la sortarea «Recomandate»", () => {
  it("paritate: cu toate pozițiile 0, ordinea e cea de dinainte (sortOrder, apoi cea mai recentă publicare)", async () => {
    await withCollection(async ({ reader, collectionId, last, older, newer }) => {
      expect(await order(reader, { collectionId })).toEqual([newer, older, last]);
    });
  });

  it("poziția din colecție contează întâi", async () => {
    await withCollection(async (fixture) => {
      const { reader, collectionId, last, older, newer } = fixture;
      await setPositions(fixture, { [last]: 0, [older]: 1, [newer]: 2 });
      expect(await order(reader, { collectionId })).toEqual([last, older, newer]);
    });
  });

  it("la poziții egale rămâne ordinea de dinainte", async () => {
    await withCollection(async (fixture) => {
      const { reader, collectionId, last, older, newer } = fixture;
      await setPositions(fixture, { [newer]: 1 });
      expect(await order(reader, { collectionId })).toEqual([older, last, newer]);
    });
  });

  it("poziția dintr-o altă colecție nu contează", async () => {
    await withCollection(async (fixture) => {
      const { reader, tx, collectionId, last, older, newer } = fixture;
      const other = await tx.collection.create({ data: { slug: `col-${uid()}`, name: "Alta" } });
      await tx.collectionProduct.create({
        data: { collectionId: other.id, productId: older, position: 9 },
      });
      await tx.collectionProduct.create({
        data: { collectionId: other.id, productId: last, position: 0 },
      });
      expect(await order(reader, { collectionId })).toEqual([newer, older, last]);
      expect(await order(reader, { collectionId: other.id })).toEqual([last, older]);
    });
  });

  it("celelalte sortări ale colecției nu citesc poziția", async () => {
    await withCollection(async (fixture) => {
      const { reader, collectionId, last, older, newer } = fixture;
      await setPositions(fixture, { [last]: 2, [older]: 0, [newer]: 1 });
      expect(await order(reader, { collectionId }, "price_asc")).toEqual([older, newer, last]);
      expect(await order(reader, { collectionId }, "price_desc")).toEqual([last, newer, older]);
      expect(await order(reader, { collectionId }, "name_asc")).toEqual([last, older, newer]);
      expect(await order(reader, { collectionId }, "new")).toEqual([last, newer, older]);
    });
  });

  it("celelalte liste (categoria) nu citesc poziția din colecție", async () => {
    await withCollection(async (fixture) => {
      const { reader, categoryPath, last, older, newer } = fixture;
      await setPositions(fixture, { [last]: 0, [older]: 1, [newer]: 2 });
      expect(await order(reader, { categoryPath })).toEqual([newer, older, last]);
    });
  });
});
