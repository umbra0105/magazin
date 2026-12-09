import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import { runBaseSeed } from "../seed/base-seed";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { CatalogReader, type CatalogSettings } from "./catalog-reader";

/**
 * Faza 17d: `priceValidUntil` din datele paginii produsului. Apare DOAR când promoția e activă ȘI afișată și are capăt de
 * fereastră; altfel e `null`. Ceas injectat (fără date față de «acum»).
 */
const db = getDb();
afterAll(() => db.$disconnect());

const NOW = new Date("2031-03-10T12:00:00Z");
const DAY = 86_400_000;
const at = (days: number) => new Date(NOW.getTime() + days * DAY);
const uid = (): string => randomUUID().slice(0, 8);
const storage = new LocalStorageDriver({
  rootDir: "unused-in-test",
  appUrl: "https://magazin.test",
  signingKey: deriveSigningKey(Buffer.alloc(32, 9).toString("base64")),
});
const settings = (showSalePricing: boolean): CatalogSettings => ({
  showSalePricing,
  productsPerPage: 24,
  lowStockSteps: 2,
  defaultLeadTimeDays: 14,
});

async function withProduct(
  variant: { salePrice: number | null; saleStartsAt: Date | null; saleEndsAt: Date | null },
  fn: (read: (show: boolean) => Promise<string | null | undefined>) => Promise<void>,
) {
  await inRolledBackTransaction(db, async (tx: TestTx) => {
    await runBaseSeed(tx);
    const slug = `pv-${uid()}`;
    await tx.product.create({
      data: {
        slug,
        title: "Produs",
        status: "active",
        manageStock: false,
        variants: {
          create: {
            sku: `SKU-${uid()}`,
            price: 20_000,
            isDefault: true,
            manageStock: false,
            ...variant,
          },
        },
      },
    });
    const reader = new CatalogReader({ db: tx, storage, now: () => NOW });
    await fn(
      async (show) => (await reader.getProduct(slug, settings(show)))?.variants[0]?.priceValidUntil,
    );
  });
}

describe("priceValidUntil în datele paginii produsului", () => {
  it("promoție activă, afișată, cu capăt: capătul ferestrei (ISO)", async () => {
    await withProduct(
      { salePrice: 15_000, saleStartsAt: at(-2), saleEndsAt: at(5) },
      async (read) => {
        expect(await read(true)).toBe(at(5).toISOString());
      },
    );
  });

  it("promoție activă fără capăt de fereastră: nu există", async () => {
    await withProduct({ salePrice: 15_000, saleStartsAt: null, saleEndsAt: null }, async (read) => {
      expect(await read(true)).toBeNull();
    });
  });

  it("afișarea reducerilor oprită (implicit în magazin): nu există, ca și prețul redus", async () => {
    await withProduct(
      { salePrice: 15_000, saleStartsAt: at(-2), saleEndsAt: at(5) },
      async (read) => {
        expect(await read(false)).toBeNull();
      },
    );
  });

  it("promoție programată în viitor sau expirată: nu există", async () => {
    await withProduct(
      { salePrice: 15_000, saleStartsAt: at(3), saleEndsAt: at(9) },
      async (read) => {
        expect(await read(true)).toBeNull();
      },
    );
    await withProduct(
      { salePrice: 15_000, saleStartsAt: at(-9), saleEndsAt: at(-3) },
      async (read) => {
        expect(await read(true)).toBeNull();
      },
    );
  });

  it("fără promoție: nu există", async () => {
    await withProduct({ salePrice: null, saleStartsAt: null, saleEndsAt: null }, async (read) => {
      expect(await read(true)).toBeNull();
    });
  });
});
