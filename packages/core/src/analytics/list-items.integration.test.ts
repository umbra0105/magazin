import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { inRolledBackTransaction } from "../test-utils/rollback";
import { readDefaultSkus } from "./list-items";

/**
 * Faza 17d: SKU-ul variantei implicite a fiecărui produs dintr-o listă (`item_id` din `view_item_list`), dintr-o singură
 * interogare. Pe Postgres real, tranzacție anulată.
 */
const db = getDb();
afterAll(() => db.$disconnect());
const uid = (): string => randomUUID().replaceAll("-", "").slice(0, 10);

describe("readDefaultSkus", () => {
  it("varianta implicită a fiecărui produs; un produs fără variantă implicită ia prima variantă; produsele necunoscute lipsesc", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const a = await tx.product.create({
        data: {
          slug: `ls-${uid()}`,
          title: "A",
          variants: {
            create: [
              { sku: `A-1-${uid()}`, price: 100, position: 0, isDefault: false },
              { sku: `A-DEF-${uid()}`, price: 100, position: 1, isDefault: true },
            ],
          },
        },
        include: { variants: true },
      });
      const b = await tx.product.create({
        data: {
          slug: `ls-${uid()}`,
          title: "B",
          variants: {
            create: [{ sku: `B-1-${uid()}`, price: 100, position: 0, isDefault: false }],
          },
        },
        include: { variants: true },
      });
      const result = await readDefaultSkus(tx, [a.id, b.id, "nu-exista"]);
      expect(result.get(a.id)).toBe(a.variants.find((v) => v.isDefault)?.sku);
      expect(result.get(b.id)).toBe(b.variants[0]?.sku);
      expect(result.has("nu-exista")).toBe(false);
      expect((await readDefaultSkus(tx, [])).size).toBe(0);
    });
  });
});
