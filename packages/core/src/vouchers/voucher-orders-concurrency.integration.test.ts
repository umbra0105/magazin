import { createHash, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getDb, type Prisma } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import { CartService, type CartOwner, type CartRuntimeSettings } from "../cart/cart-service";
import { CheckoutService } from "../orders/checkout-service";
import { CHECKOUT_TERMS_CONSENT } from "../orders/consent";
import { requestOrderRefund, type OrderRefundDeps } from "../payments/order-refund";
import { processPaymentEvent } from "../payments/payment-processor";
import { confirmManualRefund } from "../payments/refund-service";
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
import { confirmBankTransferPayment } from "../orders/order-payments";
import { releaseExpiredCardVoucherHolds } from "./voucher-card-holds";
import { activateVoucherProduct, findVoucherProduct } from "./voucher-product";
import { createDueVouchers, warnExpiringVouchers } from "./voucher-purchase";
import { VOUCHER_CONSENT_DEFAULT_VERSION } from "./voucher-settings";
import { issueVoucher, heldForOrder, verifyVoucherBalances } from "./voucher-ledger";
import { inTx } from "../db-tx";
import { FeatureFlagService } from "../features/feature-flag-service";
import { createPrismaFeatureFlagStore } from "../features/prisma-store";
import { FeatureDisableBlockedError } from "../features/disable-errors";
import { readDisableBlockers } from "../features/disable-impact";
import { lockMoneyFlags } from "../features/money-flags";
import { whileHeld } from "../test-utils/flag-race";

/**
 * Voucherul pe comenzi la cereri SIMULTANE, cap-coadă, pe date COMISE și conexiuni separate (Faza 15c): două comenzi cu
 * același voucher, două rambursări care completează cardul în aceeași clipă, notificarea de eșec simultană cu jobul de
 * expirare, plata târzie simultană cu o altă comandă pe același voucher. Setările sunt comise doar cât rulează fișierul
 * (integrarea rulează fișierele pe rând) și revin exact cum erau; datele proprii se șterg la final.
 */
const db = getDb();
const STOCK_NAMESPACE = "vouco";
const tag = randomUUID().slice(0, 8);
const COUNTY = 96;
const ROUNDS = 4;
const DEMO_CARD = { code: "demo", mode: "demo" } as const;

const KEYS = ["vouchers.taxMode"] as const;
let savedSettings: Array<{ key: string; group: string; value: Prisma.JsonValue }> = [];
let savedFlag: boolean | null = null;
let channelExisted = true;
let ctx: StockContext;
let variantId = "";
let localityCode = 0;
const sirutaCodes: number[] = [];
const users: string[] = [];
const vouchers: string[] = [];
let createdVoucherProductId: string | null = null;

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
const PICKUP = {
  street: "Strada Magazinului 7",
  city: "Alba Iulia",
  county: "Alba",
  postalCode: "510000",
  country: "RO",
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
        pickupEnabled: true,
        pickupAddress: PICKUP,
        easyboxEnabled: false,
        quoteTimeoutMs: 2000,
        pallet: DEFAULT_PALLET_SETTINGS,
      }),
    }),
    cui: { lookup: async () => ({ status: "unavailable", reason: "network" }) },
    warehouseId: ctx.warehouseId,
    readSettings: async () => ({
      ...CHECKOUT_SETTINGS,
      cardProvider: DEMO_CARD,
      orderNumberPrefix: `V${tag}-`,
    }),
  });

beforeAll(async () => {
  await purgeStockLeftovers(db, STOCK_NAMESPACE);
  savedSettings = await db.setting.findMany({
    where: { key: { in: [...KEYS] } },
    select: { key: true, group: true, value: true },
  });
  savedFlag = (await db.featureFlag.findUnique({ where: { key: "vouchers" } }))?.enabled ?? null;
  await db.featureFlag.upsert({
    where: { key: "vouchers" },
    create: { key: "vouchers", enabled: true },
    update: { enabled: true },
  });
  await db.setting.upsert({
    where: { key: "vouchers.taxMode" },
    create: { key: "vouchers.taxMode", group: "vouchers", value: "single_purpose" },
    update: { value: "single_purpose" },
  });
  channelExisted = (await db.salesChannel.findUnique({ where: { code: "web" } })) !== null;
  if (!channelExisted) {
    await db.salesChannel.create({ data: { code: "web", name: "Web (test)", isSystem: false } });
  }
  ctx = await createStockContext(db, { namespace: STOCK_NAMESPACE });
  const base = 955_000 + Math.floor(Math.random() * 4_000);
  const unit = (offset: number, name: string, parentCode: number | null, tip: number) =>
    db.sirutaUnit.create({
      data: {
        code: base + offset,
        countyCode: COUNTY,
        name,
        parentCode,
        tip,
        level: offset + 1,
        sourceVersion: "t",
      },
    });
  const county = await unit(0, "JUDEȚUL VOUCHERE", null, 40);
  const uat = await unit(1, "COMUNA VOUCHERE", county.code, 3);
  const locality = await unit(2, "SAT VOUCHERE", uat.code, 22);
  localityCode = locality.code;
  sirutaCodes.push(locality.code, uat.code, county.code);
  const created = await addStockProduct(db, ctx, {
    status: "active",
    variants: [{ physical: "500" }],
  });
  variantId = created.variants[0]!.id;
  await db.productVariant.update({
    where: { id: variantId },
    data: { price: 32_000, weightGrams: 1000, lengthMm: 100, widthMm: 100, heightMm: 100 },
  });
});

afterAll(async () => {
  const orders = (
    await db.order.findMany({
      where: { OR: [{ voucherId: { in: vouchers } }, { number: { startsWith: `V${tag}-` } }] },
      select: { id: true },
    })
  ).map((o) => o.id);
  const payments = (
    await db.payment.findMany({ where: { orderId: { in: orders } }, select: { id: true } })
  ).map((p) => p.id);
  await db.cart.deleteMany({ where: { userId: { in: users } } });
  await db.paymentWebhookEvent.deleteMany({ where: { paymentId: { in: payments } } });
  await db.refund.deleteMany({ where: { orderId: { in: orders } } });
  await purgeStockContext(db, ctx);
  await db.order.deleteMany({ where: { id: { in: orders } } });
  await db.voucher.deleteMany({
    where: { OR: [{ id: { in: vouchers } }, { purchasedOrderId: { in: orders } }] },
  });
  await db.emailDispatch.deleteMany({
    where: { OR: vouchers.map((id) => ({ eventKey: `voucher-warning:${id}` })) },
  });
  if (createdVoucherProductId) {
    await db.product.deleteMany({ where: { id: createdVoucherProductId } });
  }
  await db.user.deleteMany({ where: { id: { in: users } } });
  await db.sirutaUnit.deleteMany({ where: { code: { in: sirutaCodes } } });
  if (!channelExisted) await db.salesChannel.deleteMany({ where: { code: "web" } });
  await db.setting.deleteMany({ where: { key: { in: [...KEYS] } } });
  for (const row of savedSettings) {
    await db.setting.create({
      data: { key: row.key, group: row.group, value: row.value ?? (null as never) },
    });
  }
  if (savedFlag === null) await db.featureFlag.deleteMany({ where: { key: "vouchers" } });
  else await db.featureFlag.update({ where: { key: "vouchers" }, data: { enabled: savedFlag } });
  await db.$disconnect();
});

async function buyer() {
  const id = `vco_${tag}_${randomUUID().slice(0, 12)}`;
  await db.user.create({
    data: { id, name: "Concurență", email: `${id}@exemplu.test`, emailVerified: true },
  });
  users.push(id);
  const owner: CartOwner = { kind: "user", userId: id };
  await createCart(db).add(owner, { variantId, quantity: "minimum" });
  return owner;
}

async function makeVoucher(valueMinor: number) {
  const made = await inTx(db, (tx) =>
    issueVoucher(tx, {
      valueMinor,
      expiresAt: new Date(Date.now() + 200 * 86_400_000),
      prefix: "",
      now: new Date(),
    }),
  );
  vouchers.push(made.voucherId);
  return { id: made.voucherId, code: made.code };
}

/** Intrarea de plasare cu cardul și ridicare personală, plătită parțial cu voucherul dat. */
async function inputFor(owner: CartOwner, code: string, method: "card" | "voucher" = "card") {
  const checkout = checkoutService();
  const destination = { countyCode: COUNTY, localityCode, postalCode: "123456" };
  const query = { owner, destination, paymentMethod: method, voucherCode: code };
  const first = await checkout.preview(query);
  const offer = first.shipping!.offers.find((o) => o.kind === "pickup")!;
  const preview = await checkout.preview({ ...query, offerCode: offer.code });
  return {
    idempotencyKey: randomUUID(),
    expectedTotalMinor: preview.totals!.totalMinor,
    contact: { email: `v-${tag}@exemplu.test`, phone: "0722123456" },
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
    shippingOfferCode: offer.code,
    paymentMethod: method,
    consent: { accepted: true, version: CHECKOUT_TERMS_CONSENT.version },
    voucher: { code, expectedAmountMinor: preview.voucher!.applied!.amountMinor },
  };
}

async function place(owner: CartOwner, code: string): Promise<string> {
  const result = await checkoutService().place(owner, await inputFor(owner, code));
  return result.orderId;
}

/** Notificarea de plată, înregistrată ca la primire; procesarea o face apelantul. */
async function notification(orderId: string, outcome: "paid" | "failed") {
  const payment = await db.payment.findFirstOrThrow({
    where: { orderId },
    orderBy: { attemptNo: "desc" },
  });
  const event = await db.paymentWebhookEvent.create({
    data: {
      provider: "demo",
      eventId: randomUUID(),
      status: "received",
      bodyHash: createHash("sha256").update(randomUUID()).digest("hex"),
      paymentId: payment.id,
      normalized: {
        paymentRef: payment.id,
        providerRef: `demo-${payment.id}`,
        outcome,
        rawStatus: outcome,
        amountMinor: payment.amountMinor,
        currency: "RON",
        cardLast4: null,
      },
      receivedAt: new Date(),
    },
  });
  return () =>
    processPaymentEvent({ db, getProvider: async () => null, now: () => new Date() }, event.id);
}

const refundDeps = (): OrderRefundDeps => ({
  db,
  getProvider: async () => null,
  now: () => new Date(),
  readLimitMinor: async () => null,
});

const afterReservation = () => new Date(Date.now() + 30 * 60_000);

const ledger = async (voucherId: string) =>
  (await db.voucherTransaction.findMany({ where: { voucherId }, orderBy: { seq: "asc" } })).map(
    (row) => `${row.type}:${row.amountMinor}`,
  );

const balanceOf = async (id: string) =>
  (await db.voucher.findUniqueOrThrow({ where: { id } })).balanceMinor;

const consistent = async (id: string) =>
  expect((await verifyVoucherBalances(db)).filter((row) => row.voucherId === id)).toEqual([]);

describe("cereri simultane pe comenzi cu voucher", () => {
  it("două comenzi acoperite integral de același voucher: una reușește, cealaltă primește «soldul s-a schimbat»", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const voucher = await makeVoucher(40_000);
      const [a, b] = [await buyer(), await buyer()];
      const inputA = await inputFor(a, voucher.code, "voucher");
      const inputB = await inputFor(b, voucher.code, "voucher");
      const results = await Promise.allSettled([
        checkoutService().place(a, inputA),
        checkoutService().place(b, inputB),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      expect(results.find((r) => r.status === "rejected")).toMatchObject({
        reason: { code: "VOUCHER_BALANCE_CHANGED" },
      });
      expect(await db.order.count({ where: { voucherId: voucher.id } })).toBe(1);
      expect(await balanceOf(voucher.id)).toBe(8_000);
      await consistent(voucher.id);
    }
  });

  it("două comenzi parțiale cu același voucher: tot soldul ajunge într-o singură comandă", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const voucher = await makeVoucher(20_000);
      const [a, b] = [await buyer(), await buyer()];
      const [inputA, inputB] = [await inputFor(a, voucher.code), await inputFor(b, voucher.code)];
      const results = await Promise.allSettled([
        checkoutService().place(a, inputA),
        checkoutService().place(b, inputB),
      ]);
      expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
      // după cine ajunge întâi: soldul s-a schimbat sau voucherul nu mai are sold deloc
      const rejected = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
      expect(["VOUCHER_BALANCE_CHANGED", "VOUCHER_INVALID"]).toContain(
        (rejected.reason as { code?: string }).code,
      );
      expect(await db.order.count({ where: { voucherId: voucher.id } })).toBe(1);
      expect(await balanceOf(voucher.id)).toBe(0);
      await consistent(voucher.id);
    }
  });

  it("două rambursări simultane care completează cardul: voucherul revine EXACT o dată", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const voucher = await makeVoucher(20_000);
      const orderId = await place(await buyer(), voucher.code);
      await (
        await notification(orderId, "paid")
      )();
      const ids: string[] = [];
      for (const amountMinor of [5_000, 7_000]) {
        const result = await requestOrderRefund(refundDeps(), {
          orderId,
          amountMinor,
          reason: "gest comercial",
          idempotencyKey: randomUUID(),
          actorLabel: "admin@test.ro",
          actorUnlimited: true,
        });
        ids.push(result.refundId);
      }
      await Promise.all(
        ids.map((refundId) =>
          confirmManualRefund(refundDeps(), {
            refundId,
            reference: "ext",
            actorLabel: "admin@test.ro",
          }),
        ),
      );
      expect(await ledger(voucher.id)).toEqual(["issue:20000", "redeem:-20000", "refund:20000"]);
      expect(await balanceOf(voucher.id)).toBe(20_000);
      expect(await db.orderEvent.count({ where: { orderId, type: "voucher.restored" } })).toBe(1);
      await consistent(voucher.id);
    }
  });

  it("notificarea de eșec și jobul de expirare în aceeași clipă: o singură eliberare", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const voucher = await makeVoucher(20_000);
      const orderId = await place(await buyer(), voucher.code);
      const failed = await notification(orderId, "failed");
      await Promise.all([
        failed(),
        releaseExpiredCardVoucherHolds(db, { now: afterReservation() }),
        releaseExpiredCardVoucherHolds(db, { now: afterReservation() }),
      ]);
      expect(await ledger(voucher.id)).toEqual(["issue:20000", "redeem:-20000", "release:20000"]);
      await consistent(voucher.id);
    }
  });

  it("plată târzie simultană cu o altă comandă pe același voucher: banii din voucher ajung într-un singur loc", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const voucher = await makeVoucher(20_000);
      const first = await place(await buyer(), voucher.code);
      await releaseExpiredCardVoucherHolds(db, { now: afterReservation() });
      const second = await buyer();
      const secondInput = await inputFor(second, voucher.code);
      const paid = await notification(first, "paid");
      const [, placed] = await Promise.allSettled([
        paid(),
        checkoutService().place(second, secondInput),
      ]);
      const a = await db.order.findUniqueOrThrow({
        where: { id: first },
        include: { refunds: true },
      });
      const heldA = await heldForOrder(db, first);
      if (placed.status === "fulfilled") {
        // a doua comandă a luat voucherul: prima e anulată, iar cardul se rambursează
        expect(a).toMatchObject({ status: "cancelled", paymentStatus: "paid" });
        expect(a.refunds).toMatchObject([{ kind: "auto_late_payment", amountMinor: 12_000 }]);
        expect(heldA).toBe(0);
        expect(await heldForOrder(db, placed.value.orderId)).toBe(20_000);
      } else {
        expect(a).toMatchObject({ status: "confirmed", paymentStatus: "paid" });
        expect(a.refunds).toEqual([]);
        expect(heldA).toBe(20_000);
      }
      expect(await balanceOf(voucher.id)).toBe(0);
      await consistent(voucher.id);
    }
  });
});

describe("joburile voucherelor rulate simultan", () => {
  it("trei joburi de creare deodată pe aceeași comandă plătită: un singur voucher și un singur rând de email per destinatar", async () => {
    const existed = (await findVoucherProduct(db)) !== null;
    const { productId } = await activateVoucherProduct(db, {
      title: "Voucher cadou",
      optionName: "Valoare",
      valueLabel: (price) => `${price / 100} lei`,
    });
    if (!existed) createdVoucherProductId = productId;
    const gift = await db.productVariant.findFirstOrThrow({
      where: { productId, price: 20_000 },
    });
    for (let round = 0; round < ROUNDS; round += 1) {
      const id = `vco_${tag}_${randomUUID().slice(0, 12)}`;
      await db.user.create({
        data: { id, name: "Cumpărător", email: `${id}@exemplu.test`, emailVerified: true },
      });
      users.push(id);
      const owner: CartOwner = { kind: "user", userId: id };
      await createCart(db).add(owner, {
        variantId: gift.id,
        quantity: "minimum",
        gift: { recipientEmail: `dest-${id}@exemplu.test`, message: "" },
      });
      const checkout = checkoutService();
      const preview = await checkout.preview({
        owner,
        destination: null,
        paymentMethod: "bank_transfer",
      });
      const placed = await checkout.place(owner, {
        idempotencyKey: randomUUID(),
        expectedTotalMinor: preview.totals!.totalMinor,
        contact: { email: `${id}@exemplu.test`, phone: "0722123456" },
        billing: {
          sameAsShipping: false,
          address: {
            fullName: "Ion Popescu",
            phone: "0722123456",
            countyCode: COUNTY,
            localityCode,
            street: "Str. Exemplu 1",
            postalCode: "123456",
          },
        },
        company: null,
        paymentMethod: "bank_transfer",
        consent: { accepted: true, version: CHECKOUT_TERMS_CONSENT.version },
        voucherConsent: { accepted: true, version: VOUCHER_CONSENT_DEFAULT_VERSION },
      });
      await confirmBankTransferPayment(db, placed.orderId, { now: new Date() });
      const now = new Date();
      await Promise.all([1, 2, 3].map(() => createDueVouchers(db, { now })));
      const made = await db.voucher.findMany({ where: { purchasedOrderId: placed.orderId } });
      expect(made).toHaveLength(1);
      vouchers.push(made[0]!.id);
      await consistent(made[0]!.id);
      const mails = await db.emailDispatch.findMany({
        where: { orderId: placed.orderId, template: { startsWith: "voucher." } },
      });
      expect(mails.map((m) => m.template).sort()).toEqual([
        "voucher.purchased",
        "voucher.received",
      ]);
    }
  });

  it("trei joburi de avertizare deodată: un singur email pe voucher", async () => {
    for (let round = 0; round < ROUNDS; round += 1) {
      const made = await inTx(db, (tx) =>
        issueVoucher(tx, {
          valueMinor: 20_000,
          expiresAt: new Date(Date.now() + 5 * 86_400_000),
          prefix: "",
          now: new Date(),
          email: `warn-${tag}-${round}@exemplu.test`,
        }),
      );
      vouchers.push(made.voucherId);
      const now = new Date();
      await Promise.all([1, 2, 3].map(() => warnExpiringVouchers(db, { now })));
      expect(
        await db.emailDispatch.count({ where: { eventKey: `voucher-warning:${made.voucherId}` } }),
      ).toBe(1);
    }
  });
});

describe("oprirea funcției «Vouchere cadou» în timp ce se plasează o comandă", () => {
  const flags = new FeatureFlagService(createPrismaFeatureFlagStore(db), {
    get: async () => null,
    set: async () => undefined,
    del: async () => undefined,
  });
  const turnOn = () =>
    db.featureFlag.update({ where: { key: "vouchers" }, data: { enabled: true } });
  const turnOff = (tx: Prisma.TransactionClient) =>
    tx.featureFlag.update({ where: { key: "vouchers" }, data: { enabled: false } });

  it("comanda cu voucher pornită cât oprirea nu e comisă: așteaptă și e refuzată, iar soldul rămâne întreg", async () => {
    const voucher = await makeVoucher(20_000);
    const owner = await buyer();
    const input = await inputFor(owner, voucher.code);
    const result = await whileHeld(db, turnOff, () => checkoutService().place(owner, input));
    await turnOn();
    expect(result).toMatchObject({ status: "rejected", reason: { code: "VOUCHER_UNAVAILABLE" } });
    expect(await db.order.count({ where: { voucherId: voucher.id } })).toBe(0);
    expect(await balanceOf(voucher.id)).toBe(20_000);
  });

  it("oprirea cerută cât o comandă e în curs de plasare: o așteaptă, o numără și e refuzată", async () => {
    const balance = async () =>
      (await readDisableBlockers(db, "vouchers", new Date())).find(
        (line) => line.code === "vouchers_balance",
      )?.amountMinor ?? 0;
    const before = await balance();
    const result = await whileHeld(
      db,
      async (tx) => {
        await lockMoneyFlags(tx);
        const made = await issueVoucher(tx, {
          valueMinor: 20_000,
          expiresAt: new Date(Date.now() + 200 * 86_400_000),
          prefix: "",
          now: new Date(),
        });
        vouchers.push(made.voucherId);
      },
      () => flags.setEnabled("vouchers", false),
    );
    expect(result.status).toBe("rejected");
    const reason = (result as PromiseRejectedResult).reason as FeatureDisableBlockedError;
    expect(reason).toBeInstanceOf(FeatureDisableBlockedError);
    expect(reason.blockers.find((line) => line.code === "vouchers_balance")?.amountMinor).toBe(
      before + 20_000,
    );
    expect((await db.featureFlag.findUniqueOrThrow({ where: { key: "vouchers" } })).enabled).toBe(
      true,
    );
  });
});
