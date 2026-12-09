import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { setMarketingConsent } from "../account/profile";
import { abandonedCartSettingsFrom } from "./abandoned-cart-settings";
import { queueAbandonedCartReminders } from "./abandoned-cart";

/**
 * Faza 17c, rulări SIMULTANE ale jobului pe date comise (conexiuni separate): același pas al aceluiași episod pleacă o singură dată
 * (un rând de memento, un email în outbox). Tot ce se creează aici se șterge la final; nu se scrie nimic în audit.
 */
const db = getDb();
const tag = Math.random().toString(36).slice(2, 10);
const NOW = new Date(Date.now());
let warehouseId: string | null = null;
const ids: { users: string[]; products: string[]; carts: string[] } = {
  users: [],
  products: [],
  carts: [],
};

afterAll(async () => {
  await db.emailDispatch.deleteMany({ where: { recipient: { contains: `conc-${tag}` } } });
  await db.abandonedCartReminder.deleteMany({ where: { userId: { in: ids.users } } });
  await db.cart.deleteMany({ where: { id: { in: ids.carts } } });
  await db.newsletterSubscriber.deleteMany({ where: { userId: { in: ids.users } } });
  await db.user.deleteMany({ where: { id: { in: ids.users } } });
  await db.product.deleteMany({ where: { id: { in: ids.products } } });
  // depozitul creat aici (doar pe o bază fără depozit implicit) se șterge dacă alt test nu l-a folosit între timp
  if (warehouseId) await db.warehouse.delete({ where: { id: warehouseId } }).catch(() => undefined);
  await db.$disconnect();
});

describe("coșul abandonat sub rulări simultane", () => {
  it("6 rulări deodată pe 3 coșuri: exact un memento și un email pe coș", async () => {
    if (!(await db.warehouse.findFirst({ where: { isDefault: true } }))) {
      warehouseId = (
        await db.warehouse.create({
          data: { code: `w_${tag}`, name: "Depozit probă", isDefault: true },
        })
      ).id;
    }
    const carts: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const user = await db.user.create({
        data: {
          id: `u_${tag}_${i}`,
          name: "Client",
          email: `conc-${tag}-${i}@exemplu.test`,
          emailVerified: true,
        },
      });
      ids.users.push(user.id);
      await setMarketingConsent(db, user.id, true, new Date(NOW.getTime() - 86_400_000));
      const product = await db.product.create({
        data: {
          slug: `conc-${tag}-${i}`,
          title: `Produs ${i}`,
          status: "active",
          type: "physical",
          manageStock: false,
          stockStatus: "instock",
        },
      });
      ids.products.push(product.id);
      const variant = await db.productVariant.create({
        data: { productId: product.id, sku: `C-${tag}-${i}`, price: 10_000, isDefault: true },
      });
      const cart = await db.cart.create({
        data: {
          userId: user.id,
          expiresAt: new Date(NOW.getTime() + 30 * 86_400_000),
          items: { create: [{ variantId: variant.id, quantity: 10_000n }] },
        },
      });
      ids.carts.push(cart.id);
      carts.push(cart.id);
      await db.$executeRaw`UPDATE cart SET "updatedAt" = ${new Date(NOW.getTime() - 120 * 60_000)} WHERE id = ${cart.id}`;
    }
    const settings = abandonedCartSettingsFrom(new Map(), true);
    await Promise.all(
      Array.from({ length: 6 }, () =>
        queueAbandonedCartReminders(db, { now: NOW, settings, limit: 500 }),
      ),
    );
    for (const cartId of carts) {
      const rows = await db.abandonedCartReminder.findMany({ where: { cartId } });
      expect(rows.map((row) => [row.step, row.status])).toEqual([[1, "queued"]]);
      expect(
        await db.emailDispatch.count({
          where: {
            template: "marketing.abandoned_cart_1",
            eventKey: { startsWith: `abandoned-cart:${cartId}:` },
          },
        }),
      ).toBe(1);
    }
  });
});
