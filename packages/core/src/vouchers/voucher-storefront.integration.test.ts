import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import { CatalogReader, type CatalogSettings } from "../storefront/catalog-reader";
import { harness, type Harness } from "../test-utils/checkout-fixtures";
import { VOUCHER_TEXTS, enableVouchers, makeVoucher } from "../test-utils/voucher-fixtures";
import { createUser } from "../test-utils/digital-fixtures";
import { listCustomerVouchers } from "./voucher-account";
import { activateVoucherProduct } from "./voucher-product";

/**
 * Vitrina și voucherele (Faza 15c, D19 și §5): cu funcția oprită sau cu `taxMode` gol, produsul «Voucher cadou» nu are pagină,
 * nu apare în listări și nu intră în harta sitului; celelalte produse nu sunt atinse.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const storage = new LocalStorageDriver({
  rootDir: "unused-in-test",
  appUrl: "https://magazin.test",
  signingKey: deriveSigningKey(Buffer.alloc(32, 9).toString("base64")),
});
const SETTINGS: CatalogSettings = {
  showSalePricing: false,
  productsPerPage: 100,
  lowStockSteps: 2,
  defaultLeadTimeDays: 14,
};

const seen = async (h: Harness, slug: string) => {
  const reader = new CatalogReader({ db: h.tx, storage });
  const page = await reader.getProduct(slug, SETTINGS);
  const listed = await reader.listProducts(
    { search: "Voucher cadou", filters: { brands: [], ranges: {}, options: {} } },
    { sort: "relevance", offset: 0, limit: 100 },
    SETTINGS,
  );
  const sitemap = await reader.listSitemapSource();
  return {
    page: page !== null,
    listed: listed.items.some((p) => p.slug === slug),
    sitemap: sitemap.products.some((p) => p.slug === slug),
  };
};

async function activated(h: Harness) {
  await enableVouchers(h.tx);
  const { productId } = await activateVoucherProduct(h.tx, VOUCHER_TEXTS);
  return h.tx.product.findUniqueOrThrow({ where: { id: productId }, select: { slug: true } });
}

describe("produsul «Voucher cadou» în vitrină", () => {
  it("cu funcția pornită și taxMode setat: are pagină, apare în listări și în harta sitului", async () => {
    await harness(async (h) => {
      const { slug } = await activated(h);
      expect(await seen(h, slug)).toEqual({ page: true, listed: true, sitemap: true });
      const page = await new CatalogReader({ db: h.tx, storage }).getProduct(slug, SETTINGS);
      expect(page).toMatchObject({ isGiftVoucher: true, isDigital: true });
    });
  });

  it.each([
    ["funcția oprită", {}, false],
    ["taxMode gol", { taxMode: null }, true],
  ])("%s: dispare de peste tot", async (_name, overrides, featureOn) => {
    await harness(async (h) => {
      const { slug } = await activated(h);
      await enableVouchers(h.tx, overrides, featureOn);
      expect(await seen(h, slug)).toEqual({ page: false, listed: false, sitemap: false });
    });
  });

  it("un produs obișnuit nu e atins de starea voucherelor", async () => {
    await harness(async (h) => {
      await enableVouchers(h.tx, { taxMode: null }, false);
      const made = await h.product({ price: 10_000 });
      const product = await h.tx.productVariant.findUniqueOrThrow({
        where: { id: made.variantId },
        select: { product: { select: { slug: true } } },
      });
      const reader = new CatalogReader({ db: h.tx, storage });
      const page = await reader.getProduct(product.product.slug, SETTINGS);
      expect(page).not.toBeNull();
      expect(page).not.toHaveProperty("isGiftVoucher");
    });
  });
});

describe("«Voucherele mele»", () => {
  it("doar voucherele trimise pe emailul VERIFICAT al contului, fără codul întreg", async () => {
    await harness(async (h) => {
      await enableVouchers(h.tx);
      const owner = await createUser(h.tx, true);
      const other = await createUser(h.tx, true);
      const mine = await makeVoucher(h.tx, 30_000, { email: owner.email.toUpperCase() });
      await makeVoucher(h.tx, 40_000, { email: other.email });
      await makeVoucher(h.tx, 50_000);
      const account = { id: owner.id, email: owner.email, emailVerified: true };
      const rows = await listCustomerVouchers(h.tx, account);
      expect(rows).toMatchObject([
        {
          lastFour: mine.code.slice(-4),
          balanceMinor: 30_000,
          valueMinor: 30_000,
          status: "active",
        },
      ]);
      expect(JSON.stringify(rows)).not.toContain(mine.code);
      expect(await listCustomerVouchers(h.tx, { ...account, emailVerified: false })).toEqual([]);
    });
  });
});
