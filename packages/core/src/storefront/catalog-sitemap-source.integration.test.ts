import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import { runBaseSeed } from "../seed/base-seed";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { CatalogReader } from "./catalog-reader";

/**
 * Faza 17d: sursa sitemap-ului conține DOAR produse active și nesterse, cu categoriile și mărcile lor active. Un produs ciornă,
 * arhivat sau în coșul de gunoi nu apare niciodată (ar da adresă care răspunde 404).
 */
const db = getDb();
afterAll(() => db.$disconnect());
const uid = (): string => randomUUID().slice(0, 8);
const storage = new LocalStorageDriver({
  rootDir: "unused-in-test",
  appUrl: "https://magazin.test",
  signingKey: deriveSigningKey(Buffer.alloc(32, 9).toString("base64")),
});

async function product(
  tx: TestTx,
  over: { status?: string; deletedAt?: Date | null; categoryId?: string; brandId?: string },
) {
  const slug = `sm-${uid()}`;
  return tx.product.create({
    data: {
      slug,
      title: `Produs ${slug}`,
      status: over.status ?? "active",
      deletedAt: over.deletedAt ?? null,
      manageStock: false,
      ...(over.brandId && { brandId: over.brandId }),
      variants: {
        create: { sku: `SKU-${uid()}`, price: 10_000, isDefault: true, manageStock: false },
      },
      ...(over.categoryId && {
        categories: { create: { categoryId: over.categoryId, isPrimary: true } },
      }),
    },
  });
}

describe("sursa sitemap-ului", () => {
  it("doar produsele active și nesterse; arhivat, ciornă și din coșul de gunoi lipsesc, la fel categoria sau marca lor", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await runBaseSeed(tx);
      const live = await tx.category.create({
        data: { slug: `c-${uid()}`, name: "Vie", path: `c-${uid()}`, depth: 0 },
      });
      const goneCat = await tx.category.create({
        data: { slug: `g-${uid()}`, name: "Goală", path: `g-${uid()}`, depth: 0 },
      });
      const goneBrand = await tx.brand.create({
        data: { slug: `b-${uid()}`, name: "Marca fără produse active" },
      });
      const ok = await product(tx, { categoryId: live.id });
      const archived = await product(tx, {
        status: "archived",
        categoryId: goneCat.id,
        brandId: goneBrand.id,
      });
      const draft = await product(tx, { status: "draft" });
      const trashed = await product(tx, { deletedAt: new Date(), categoryId: goneCat.id });
      const source = await new CatalogReader({ db: tx, storage }).listSitemapSource();
      const slugs = new Set(source.products.map((p) => p.slug));
      expect(slugs.has(ok.slug)).toBe(true);
      for (const hidden of [archived, draft, trashed])
        expect(slugs.has(hidden.slug), hidden.slug).toBe(false);
      expect(source.categories.map((c) => c.path)).toContain(live.path);
      expect(source.categories.map((c) => c.path)).not.toContain(goneCat.path);
      expect(source.brands.map((b) => b.slug)).not.toContain(goneBrand.slug);
    });
  });
});
