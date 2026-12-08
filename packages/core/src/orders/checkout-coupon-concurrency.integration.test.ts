import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import { CartService, type CartOwner, type CartRuntimeSettings } from "../cart/cart-service";
import { DemoShippingRateProvider } from "../shipping/demo-rates";
import { DEFAULT_PALLET_SETTINGS } from "../shipping/pallet";
import { ShippingService, createPrismaShippingStore } from "../shipping/shipping-service";
import { CHECKOUT_SETTINGS } from "../test-utils/checkout-fixtures";
import {
  addStockProduct,
  createStockContext,
  purgeStockContext,
  purgeStockLeftovers,
  type StockContext,
} from "../test-utils/stock-fixtures";
import { CheckoutService } from "./checkout-service";
import { CHECKOUT_TERMS_CONSENT } from "./consent";

/**
 * Plasări SIMULTANE cu același cod (Faza 17a), cap-coadă, pe date COMISE și conexiuni separate: o limită de o folosire dă
 * exact o comandă cu reducere, celelalte sunt refuzate întregi (fără comandă, fără stoc angajat), iar coșurile lor rămân.
 */
const db = getDb();
const STOCK_NAMESPACE = "cupcc";
const tag = randomUUID().slice(0, 8);
const COUNTY = 94;
const mail = (name: string) => `${name}-${tag}@cupon.test`;

let ctx: StockContext;
let variantId = "";
let localityCode = 0;
let channelExisted = true;
const sirutaCodes: number[] = [];
const discounts: string[] = [];
const carts: CartOwner[] = [];

const storage = new LocalStorageDriver({
  rootDir: "unused-in-test",
  appUrl: "https://magazin.test",
  signingKey: deriveSigningKey(Buffer.alloc(32, 5).toString("base64")),
});
const CART_SETTINGS: CartRuntimeSettings = {
  showSalePricing: false,
  taxStandardRate: 21,
  lowStockSteps: 2,
  defaultLeadTimeDays: 14,
  guestCartDays: 30,
  userCartDays: 90,
  maxLines: 50,
  maxStepsPerLine: 1000,
  freeShippingThreshold: null,
};

const createCart = (client: typeof db) =>
  new CartService({
    db: client,
    storage,
    readSettings: async () => CART_SETTINGS,
    warehouseId: ctx.warehouseId,
  });

const checkoutService = () =>
  new CheckoutService({
    db,
    createCart: (client) => createCart(client as typeof db),
    shipping: new ShippingService({
      provider: new DemoShippingRateProvider(),
      store: createPrismaShippingStore(db),
      readSettings: async () => ({
        freeShippingThresholdMinor: null,
        freeShippingClasses: ["standard"],
        pickupEnabled: false,
        pickupAddress: null,
        easyboxEnabled: false,
        quoteTimeoutMs: 2000,
        pallet: DEFAULT_PALLET_SETTINGS,
      }),
    }),
    cui: { lookup: async () => ({ status: "unavailable", reason: "network" }) },
    warehouseId: ctx.warehouseId,
    readSettings: async () => ({ ...CHECKOUT_SETTINGS, orderNumberPrefix: `C${tag}-` }),
  });

beforeAll(async () => {
  await purgeStockLeftovers(db, STOCK_NAMESPACE);
  channelExisted = (await db.salesChannel.findUnique({ where: { code: "web" } })) !== null;
  if (!channelExisted) {
    await db.salesChannel.create({ data: { code: "web", name: "Web (test)", isSystem: false } });
  }
  ctx = await createStockContext(db, { namespace: STOCK_NAMESPACE });
  const base = 951_000 + Math.floor(Math.random() * 4_000);
  const unit = (
    code: number,
    name: string,
    parentCode: number | null,
    tip: number,
    level: number,
  ) =>
    db.sirutaUnit.create({
      data: { code, countyCode: COUNTY, name, parentCode, tip, level, sourceVersion: "t" },
    });
  const county = await unit(base, "JUDEȚUL CUPON", null, 40, 1);
  const uat = await unit(base + 1, "COMUNA CUPON", county.code, 3, 2);
  const locality = await unit(base + 2, "SAT CUPON", uat.code, 22, 3);
  localityCode = locality.code;
  sirutaCodes.push(locality.code, uat.code, county.code);
  const made = await addStockProduct(db, ctx, {
    status: "active",
    variants: [{ physical: "500" }],
  });
  variantId = made.variants[0]!.id;
  await db.productVariant.update({
    where: { id: variantId },
    data: { price: 100_000, weightGrams: 1000, lengthMm: 100, widthMm: 100, heightMm: 100 },
  });
});

afterAll(async () => {
  const orders = await db.order.findMany({
    where: { email: { endsWith: `-${tag}@cupon.test` } },
    select: { id: true },
  });
  for (const owner of carts) await createCart(db).clearAfterOrder(owner);
  await purgeStockContext(db, ctx);
  await db.order.deleteMany({ where: { id: { in: orders.map((o) => o.id) } } });
  await db.discount.deleteMany({ where: { id: { in: discounts } } });
  await db.sirutaUnit.deleteMany({ where: { code: { in: sirutaCodes } } });
  if (!channelExisted) await db.salesChannel.deleteMany({ where: { code: "web" } });
  await db.$disconnect();
});

async function discount(over: Record<string, unknown>) {
  const row = await db.discount.create({
    data: {
      code: `C${randomUUID().replaceAll("-", "").slice(0, 10).toUpperCase()}`,
      name: "Concurență",
      type: "percent",
      percentBps: 1_000,
      ...over,
    },
  });
  discounts.push(row.id);
  return row;
}

/** Un coș de oaspete cu codul aplicat și datele de plasare pregătite (totalul văzut include reducerea). */
async function ready(code: string, email: string) {
  const added = await createCart(db).add(
    { kind: "guest", token: null },
    { variantId, quantity: "minimum" },
  );
  const owner: CartOwner = { kind: "guest", token: added.newToken! };
  carts.push(owner);
  expect((await createCart(db).applyDiscount(owner, code)).refusal).toBeNull();
  const checkout = checkoutService();
  const destination = { countyCode: COUNTY, localityCode, postalCode: "123456" };
  const first = await checkout.preview({ owner, destination, paymentMethod: "cod" });
  const offerCode = first.shipping!.offers[0]!.code;
  const preview = await checkout.preview({ owner, destination, offerCode, paymentMethod: "cod" });
  const input = {
    idempotencyKey: randomUUID(),
    contact: { email, phone: "0722123456" },
    shipping: {
      fullName: "Ion Popescu",
      phone: "0722123456",
      countyCode: COUNTY,
      localityCode,
      street: "Str. Exemplu 1",
      postalCode: "123456",
    },
    billing: { sameAsShipping: true },
    company: null,
    shippingOfferCode: offerCode,
    paymentMethod: "cod",
    consent: { accepted: true, version: CHECKOUT_TERMS_CONSENT.version },
    expectedTotalMinor: preview.totals!.totalMinor,
    expectedCouponMinor: preview.coupon!.discountMinor,
  };
  return { owner, input };
}

async function placeAll(buyers: Array<Awaited<ReturnType<typeof ready>>>) {
  const results = await Promise.allSettled(
    buyers.map((b) => checkoutService().place(b.owner, b.input)),
  );
  return {
    placed: results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : [])),
    refused: results.flatMap((r) =>
      r.status === "rejected" ? [(r.reason as { code?: string }).code ?? String(r.reason)] : [],
    ),
  };
}

describe("plasări simultane cu același cod", () => {
  it("limita totală 1: o singură comandă cu reducere; celelalte nu lasă nimic în urmă", async () => {
    const row = await discount({ usageLimit: 1 });
    const buyers = [];
    for (let i = 0; i < 4; i += 1) buyers.push(await ready(row.code, mail(`t${i}`)));
    const { placed, refused } = await placeAll(buyers);
    expect(placed).toHaveLength(1);
    expect(refused).toEqual(["ORDER_TOTAL_CHANGED", "ORDER_TOTAL_CHANGED", "ORDER_TOTAL_CHANGED"]);
    expect(await db.discountUsage.count({ where: { discountId: row.id, status: "active" } })).toBe(
      1,
    );
    const emails = buyers.map((b) => b.input.contact.email);
    const orders = await db.order.findMany({
      where: { email: { in: emails } },
      include: { stockCommitments: true },
    });
    expect(orders).toHaveLength(1);
    expect(orders[0]!.stockCommitments).toHaveLength(1);
    // cine a pierdut își păstrează coșul, fără cod
    for (const buyer of buyers) {
      const view = await createCart(db).view(buyer.owner);
      if (buyer.input.contact.email === orders[0]!.email) continue;
      expect(view.lines).toHaveLength(1);
      expect(view.coupon).toBeUndefined();
    }
  });

  it("limita pe client 1: același email din două coșuri deodată, o singură comandă", async () => {
    const row = await discount({ usageLimitPerCustomer: 1 });
    const email = mail("acelasi");
    const buyers = [await ready(row.code, email), await ready(row.code, email.toUpperCase())];
    const { placed, refused } = await placeAll(buyers);
    expect(placed).toHaveLength(1);
    expect(refused).toEqual(["ORDER_TOTAL_CHANGED"]);
  });

  it("doar prima comandă: același email din două coșuri deodată, o singură comandă cu reducere", async () => {
    const row = await discount({ firstOrderOnly: true });
    const email = mail("prima");
    const buyers = [await ready(row.code, email), await ready(row.code, email.toUpperCase())];
    const { placed, refused } = await placeAll(buyers);
    expect(placed).toHaveLength(1);
    expect(refused).toEqual(["ORDER_TOTAL_CHANGED"]);
    expect(await db.discountUsage.count({ where: { discountId: row.id } })).toBe(1);
  });

  it("dublu clic pe aceeași comandă: o singură utilizare", async () => {
    const row = await discount({ usageLimit: 5 });
    const buyer = await ready(row.code, mail("dublu"));
    const { placed } = await placeAll([buyer, buyer]);
    expect(new Set(placed.map((p) => p.orderId)).size).toBe(1);
    expect(await db.discountUsage.count({ where: { discountId: row.id } })).toBe(1);
  });
});
