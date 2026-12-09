import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { uid } from "../test-utils/review-fixtures";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";

/**
 * Faza 17d, schema corespondenței categorie → categorie Google, pe Postgres real. Fiecare constrângere are un test care o încalcă.
 * O instrucțiune refuzată anulează tranzacția Postgres, de aceea fiecare refuz e ULTIMA operație a tranzacției lui. Fără date de
 * seed: totul se creează aici (tranzacție anulată).
 */
const db = getDb();

afterAll(async () => {
  await db.$disconnect();
});

const rejects = (fn: (tx: TestTx) => Promise<unknown>, pattern: RegExp): Promise<void> =>
  expect(
    inRolledBackTransaction(db, async (tx) => {
      await fn(tx);
      await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
    }),
  ).rejects.toThrow(pattern);

const accepts = (fn: (tx: TestTx) => Promise<unknown>) =>
  inRolledBackTransaction(db, async (tx) => {
    await fn(tx);
    await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  });

async function category(tx: TestTx): Promise<{ id: string }> {
  const key = `fc-${uid()}`;
  return tx.category.create({ data: { slug: key, name: `Categorie ${key}`, path: key, depth: 0 } });
}

describe("feed_category_mapping: forme valide", () => {
  it.each([
    ["un cod numeric din taxonomia Google", "632"],
    ["o cale în text", "Home & Garden > Pool & Spa > Pool & Spa Accessories"],
    ["un singur caracter", "1"],
    ["250 de caractere (limita)", "a".repeat(250)],
    ["diacritice și semne", "Piscine și Spa › Pompe de căldură"],
  ])("%s", async (_name, googleCategory) => {
    await accepts(async (tx) => {
      const cat = await category(tx);
      await tx.feedCategoryMapping.create({ data: { categoryId: cat.id, googleCategory } });
    });
  });
});

describe("feed_category_mapping: constrângeri", () => {
  it.each([
    ["șir gol", ""],
    ["doar spații", "   "],
    ["spații la început", " 632"],
    ["spații la sfârșit", "632 "],
    ["peste 250 de caractere", "a".repeat(251)],
    ["tabulator în text", "Home\t& Garden"],
    ["rând nou în text", "Home\n& Garden"],
    ["caracter de control", "Home\u0007Garden"],
  ])("respinge: %s", async (_name, googleCategory) => {
    await rejects(async (tx) => {
      const cat = await category(tx);
      await tx.feedCategoryMapping.create({ data: { categoryId: cat.id, googleCategory } });
    }, /feed_category_mapping_google_category_check/);
  });

  it("respinge valoarea NULL (coloana și CHECK-ul)", async () => {
    await rejects(async (tx) => {
      const cat = await category(tx);
      await tx.$executeRawUnsafe(
        `INSERT INTO feed_category_mapping (id, "categoryId", "googleCategory", "updatedAt") VALUES ('x${uid()}', '${cat.id}', NULL, now())`,
      );
    }, /null value in column "googleCategory"|feed_category_mapping_google_category_check/);
  });

  it("o categorie are cel mult o corespondență", async () => {
    await rejects(async (tx) => {
      const cat = await category(tx);
      await tx.feedCategoryMapping.create({ data: { categoryId: cat.id, googleCategory: "632" } });
      await tx.feedCategoryMapping.create({ data: { categoryId: cat.id, googleCategory: "633" } });
    }, /Unique constraint|feed_category_mapping_categoryId_key/);
  });

  it("respinge o categorie care nu există (cheie străină)", async () => {
    await rejects(async (tx) => {
      await tx.feedCategoryMapping.create({
        data: { categoryId: `inexistent-${uid()}`, googleCategory: "632" },
      });
    }, /Foreign key constraint|feed_category_mapping_categoryId_fkey/);
  });

  it("ștergerea categoriei șterge și corespondența ei", async () => {
    await accepts(async (tx) => {
      const cat = await category(tx);
      await tx.feedCategoryMapping.create({ data: { categoryId: cat.id, googleCategory: "632" } });
      await tx.category.delete({ where: { id: cat.id } });
      expect(await tx.feedCategoryMapping.count({ where: { categoryId: cat.id } })).toBe(0);
    });
  });
});
