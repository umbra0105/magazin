import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { readFeatureImpact, type NoticeCode } from "./feature-impact";
import { FEATURE_KEYS, type FeatureKey } from "./registry";

/**
 * Numerele pe care ecranul «Funcții» le arată înainte de oprire (mini-faza `functii-optionale`): ce rămâne salvat, dar nu se mai
 * vede. Baza poate avea date de la alte teste, de aceea se compară ÎNAINTE și DUPĂ. Pe Postgres real, în tranzacție anulată.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const NOW = new Date();

const count = async (tx: TestTx, key: FeatureKey, code: NoticeCode) =>
  (await readFeatureImpact(tx, key, NOW)).notices.find((line) => line.code === code)?.count ?? 0;

const uid = () => randomUUID().replaceAll("-", "").slice(0, 12);

const user = (tx: TestTx) => {
  const id = `fi_${uid()}`;
  return tx.user.create({ data: { id, name: "Client", email: `${id}@exemplu.test` } });
};

describe("readFeatureImpact: ce rămâne ascuns la oprire", () => {
  it("merge pentru fiecare funcție din registru", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      for (const key of FEATURE_KEYS) {
        const impact = await readFeatureImpact(tx, key, NOW);
        expect(Array.isArray(impact.blockers), key).toBe(true);
        expect(
          impact.notices.every((line) => line.count > 0),
          key,
        ).toBe(true);
      }
    });
  });

  it("întrebări frecvente publicate, nu și ciornele", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const before = await count(tx, "faq", "faq_published");
      const category = await tx.faqCategory.create({
        data: { name: `Categorie ${uid()}` },
      });
      for (const status of ["published", "draft"]) {
        await tx.faq.create({
          data: { categoryId: category.id, question: `Î ${uid()}?`, answer: "<p>r</p>", status },
        });
      }
      expect((await count(tx, "faq", "faq_published")) - before).toBe(1);
    });
  });

  it("abonați confirmați la newsletter și mementouri de coș aflate în coadă", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const before = await count(tx, "newsletter", "newsletter_confirmed");
      await tx.newsletterSubscriber.create({
        data: {
          email: `n-${uid()}@exemplu.test`,
          status: "confirmed",
          source: "footer",
          consentText: "Acord de test",
          consentAt: NOW,
          confirmedAt: NOW,
        },
      });
      expect((await count(tx, "newsletter", "newsletter_confirmed")) - before).toBe(1);

      const queued = await count(tx, "abandonedCart", "cart_reminders_queued");
      const client = await user(tx);
      await tx.abandonedCartReminder.create({
        data: { userId: client.id, cartId: `cart_${uid()}`, step: 1, episodeAt: NOW },
      });
      expect((await count(tx, "abandonedCart", "cart_reminders_queued")) - queued).toBe(1);
    });
  });

  it("fișele explodate salvate", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const before = await count(tx, "partsDiagrams", "parts_diagrams");
      const media = await tx.media.create({
        data: {
          storageKey: `fi/${uid()}.png`,
          checksum: uid(),
          originalName: "fisa.png",
          mime: "image/png",
          sizeBytes: 10,
        },
      });
      await tx.partsDiagram.create({ data: { title: `Fișă ${uid()}`, mediaId: media.id } });
      expect((await count(tx, "partsDiagrams", "parts_diagrams")) - before).toBe(1);
    });
  });

  it("favorite salvate și stoc în depozite secundare", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const saved = await count(tx, "wishlist", "wishlist_items");
      const elsewhere = await count(tx, "multiWarehouse", "warehouse_stock");
      const product = await tx.product.create({
        data: { slug: `fi-${uid()}`, title: "Produs de test", status: "active" },
      });
      const variant = await tx.productVariant.create({
        data: { productId: product.id, sku: `FI-${uid()}`, price: 1000 },
      });
      const client = await user(tx);
      await tx.wishlistItem.create({ data: { userId: client.id, variantId: variant.id } });
      const warehouse = await tx.warehouse.create({
        data: { code: `fi_${uid()}`, name: "Depozit de test" },
      });
      await tx.inventoryItem.create({
        data: { variantId: variant.id, warehouseId: warehouse.id, physical: 10_000n },
      });
      expect((await count(tx, "wishlist", "wishlist_items")) - saved).toBe(1);
      expect((await count(tx, "multiWarehouse", "warehouse_stock")) - elsewhere).toBe(1);
    });
  });
});
