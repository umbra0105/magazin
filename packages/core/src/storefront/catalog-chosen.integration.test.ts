import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import { runBaseSeed } from "../seed/base-seed";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { CatalogReader, type CatalogSettings } from "./catalog-reader";

/**
 * Produsele alese manual într-un bloc (Faza 16b): doar cele active și disponibile, în ordinea aleasă; ce a fost retras,
 * arhivat, șters ori nu mai e disponibil dispare fără eroare. Fără cost în ce iese. Pe Postgres real, în tranzacție anulată.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const storage = new LocalStorageDriver({
  rootDir: "unused-in-test",
  appUrl: "https://magazin.test",
  signingKey: deriveSigningKey(Buffer.alloc(32, 9).toString("base64")),
});
const uid = (): string => randomUUID().slice(0, 8);

const settings: CatalogSettings = {
  showSalePricing: false,
  productsPerPage: 24,
  lowStockSteps: 2,
  defaultLeadTimeDays: 14,
};

async function makeProduct(
  tx: TestTx,
  over: { status?: string; deletedAt?: Date; stockStatus?: string; isGiftVoucher?: boolean } = {},
) {
  const slug = `ales-${uid()}`;
  return tx.product.create({
    data: {
      slug,
      title: `Produs ${slug}`,
      status: over.status ?? "active",
      deletedAt: over.deletedAt ?? null,
      manageStock: false,
      stockStatus: over.stockStatus ?? "instock",
      isGiftVoucher: over.isGiftVoucher ?? false,
      ...(over.isGiftVoucher && { type: "digital" }),
      publishedAt: new Date(),
      variants: {
        create: { sku: `SKU-${uid()}`, price: 10000, costPrice: 4321, isDefault: true },
      },
    },
  });
}

const run = <T>(fn: (reader: CatalogReader, tx: TestTx) => Promise<T>) =>
  inRolledBackTransaction(db, async (tx) => {
    await runBaseSeed(tx);
    return fn(new CatalogReader({ db: tx, storage }), tx);
  });

describe("produsele alese manual", () => {
  it("vin în ordinea aleasă, nu în ordinea catalogului", async () => {
    await run(async (reader, tx) => {
      const [a, b, c] = [await makeProduct(tx), await makeProduct(tx), await makeProduct(tx)];
      const list = await reader.listChosen([c.id, a.id, b.id], settings);
      expect(list.map((p) => p.id)).toEqual([c.id, a.id, b.id]);
    });
  });

  it("ciorna, arhivatul, ștersul, cel indisponibil și un identificator dispărut lipsesc, fără eroare", async () => {
    await run(async (reader, tx) => {
      const kept = await makeProduct(tx);
      const onOrder = await makeProduct(tx, { stockStatus: "onbackorder" });
      const gone = [
        await makeProduct(tx, { status: "draft" }),
        await makeProduct(tx, { status: "archived" }),
        await makeProduct(tx, { deletedAt: new Date(Date.now() - 1000) }),
        await makeProduct(tx, { stockStatus: "outofstock" }),
      ];
      const list = await reader.listChosen(
        [...gone.map((p) => p.id), "nu-exista", onOrder.id, kept.id],
        settings,
      );
      expect(list.map((p) => p.id)).toEqual([onOrder.id, kept.id]);
      expect(
        await reader.listChosen(
          gone.map((p) => p.id),
          settings,
        ),
      ).toEqual([]);
      expect(await reader.listChosen([], settings)).toEqual([]);
    });
  });

  it("un produs retras după ce a fost ales dispare la următoarea citire", async () => {
    await run(async (reader, tx) => {
      const product = await makeProduct(tx);
      expect(await reader.listChosen([product.id], settings)).toHaveLength(1);
      await tx.product.update({ where: { id: product.id }, data: { status: "draft" } });
      expect(await reader.listChosen([product.id], settings)).toEqual([]);
    });
  });

  it("«Voucher cadou» apare doar cât voucherele se pot vinde (aceeași regulă ca în liste)", async () => {
    await run(async (reader, tx) => {
      const voucher = await makeProduct(tx, { isGiftVoucher: true });
      await tx.featureFlag.updateMany({ where: { key: "vouchers" }, data: { enabled: false } });
      expect(await reader.listChosen([voucher.id], settings)).toEqual([]);
    });
  });

  it("nu scoate prețul de cost", async () => {
    await run(async (reader, tx) => {
      const product = await makeProduct(tx);
      const list = await reader.listChosen([product.id], settings);
      const out = JSON.stringify(list, (_k, v: unknown) => (typeof v === "bigint" ? String(v) : v));
      expect(out).not.toContain("4321");
      expect(out.toLowerCase()).not.toContain("cost");
    });
  });
});

describe("care produse apar într-o listă publică (pentru ecranul colecțiilor, Faza 16c)", () => {
  it("și cele indisponibile (lista le arată), dar nu ciornele, arhivatele sau cele șterse", async () => {
    await run(async (reader, tx) => {
      const shown = [await makeProduct(tx), await makeProduct(tx, { stockStatus: "outofstock" })];
      const hidden = [
        await makeProduct(tx, { status: "draft" }),
        await makeProduct(tx, { status: "archived" }),
        await makeProduct(tx, { deletedAt: new Date(Date.now() - 1000) }),
      ];
      const ids = [...shown, ...hidden].map((p) => p.id);
      expect(await reader.publicIds([...ids, "nu-exista"])).toEqual(
        new Set(shown.map((p) => p.id)),
      );
      expect(await reader.publicIds([])).toEqual(new Set());
    });
  });
});
