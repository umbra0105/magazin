import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { vatFromGross } from "@ecom/shared";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";

/**
 * Faza 17a, schema cupoanelor, pe Postgres real. Fiecare constrângere are un test care o încalcă, iar CHECK-urile compuse au și
 * cazul «una setată, una nulă» (un CHECK cu rezultat NULL TRECE). O instrucțiune refuzată anulează tranzacția Postgres, de
 * aceea fiecare refuz e ULTIMA operație a tranzacției lui. Fără date de seed: totul se creează aici.
 *
 * Singura regulă EXISTENTĂ schimbată (aprobată de utilizator la 2026-12-08) e funcția `order_totals_integrity`: din TVA-ul
 * liniilor se scade și TVA-ul cuponului. Triggerele ei rămân aceleași.
 */
const db = getDb();
const committed: { orders: string[]; channels: string[]; discounts: string[] } = {
  orders: [],
  channels: [],
  discounts: [],
};

afterAll(async () => {
  // ștergerea comenzii ia cu ea utilizarea cuponului (cascadă); aplicația nu șterge niciodată o comandă
  await db.order.deleteMany({ where: { id: { in: committed.orders } } });
  await db.discount.deleteMany({ where: { id: { in: committed.discounts } } });
  await db.salesChannel.deleteMany({ where: { id: { in: committed.channels } } });
  await db.$disconnect();
});

const uid = (): string => randomUUID().replaceAll("-", "").slice(0, 12);
const inDays = (days: number): Date => new Date(Date.now() + days * 86_400_000);
const RATE = 2100;
const vat = (gross: number): number => vatFromGross(gross, RATE);
const newCode = (): string => `T${uid().toUpperCase()}`;

const rejects = async (fn: (tx: TestTx) => Promise<unknown>, pattern: RegExp): Promise<void> => {
  await expect(
    inRolledBackTransaction(db, async (tx) => {
      await fn(tx);
      // verificările amânate până la COMMIT rulează acum (tranzacția se anulează oricum)
      await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
    }),
  ).rejects.toThrow(pattern);
};

const accepts = (fn: (tx: TestTx) => Promise<unknown>) =>
  inRolledBackTransaction(db, async (tx) => {
    await fn(tx);
    await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  });

// ------------------------------------------------------------------------------------------------------------- cuponul

const discountData = (over: Record<string, unknown> = {}) => ({
  code: newCode(),
  name: "Cupon de probă",
  type: "percent",
  percentBps: 1_000,
  ...over,
});
const fixed = (over: Record<string, unknown> = {}) =>
  discountData({ type: "fixed", percentBps: null, amountMinor: 5_000, ...over });
const freeShipping = (over: Record<string, unknown> = {}) =>
  discountData({ type: "free_shipping", percentBps: null, ...over });

const create = (tx: TestTx, data: ReturnType<typeof discountData>) => tx.discount.create({ data });

describe("discount: forme valide", () => {
  it.each([
    ["procent", discountData()],
    ["procent 100% cu plafon", discountData({ percentBps: 10_000, maxDiscountMinor: 1 })],
    ["sumă fixă cu minim", fixed({ minSubtotalMinor: 10_000 })],
    ["transport gratuit simplu", freeShipping()],
    [
      "transport gratuit cu clase și plafon",
      freeShipping({ freeShippingClasses: ["standard", "pallet"], maxShippingMinor: 3_000 }),
    ],
    ["limite de utilizare", discountData({ usageLimit: 1, usageLimitPerCustomer: 1 })],
    ["doar început", discountData({ startsAt: inDays(1) })],
    ["doar sfârșit", discountData({ endsAt: inDays(-1) })],
    ["interval", discountData({ startsAt: inDays(1), endsAt: inDays(2) })],
  ])("%s", async (_label, data) => {
    await accepts((tx) => create(tx, data));
  });
});

describe("discount: constrângeri", () => {
  it.each([
    [
      "tip necunoscut",
      discountData({ type: "bogof", percentBps: null }),
      /discount_(type|value)_check/,
    ],
    ["procent fără valoare", discountData({ percentBps: null }), /discount_value_check/],
    ["procent 0", discountData({ percentBps: 0 }), /discount_value_check/],
    ["procent peste 100%", discountData({ percentBps: 10_001 }), /discount_value_check/],
    ["procent cu și sumă", discountData({ amountMinor: 100 }), /discount_value_check/],
    ["sumă fixă fără sumă", fixed({ amountMinor: null }), /discount_value_check/],
    ["sumă fixă 0", fixed({ amountMinor: 0 }), /discount_value_check/],
    ["sumă fixă cu și procent", fixed({ percentBps: 100 }), /discount_value_check/],
    ["transport cu procent", freeShipping({ percentBps: 100 }), /discount_value_check/],
    ["transport cu sumă", freeShipping({ amountMinor: 100 }), /discount_value_check/],
    [
      "plafon de transport pe procent",
      discountData({ maxShippingMinor: 100 }),
      /discount_shipping_check/,
    ],
    [
      "clase de transport pe sumă fixă",
      fixed({ freeShippingClasses: ["standard"] }),
      /discount_shipping_check/,
    ],
    [
      "clasă de transport necunoscută",
      freeShipping({ freeShippingClasses: ["drona"] }),
      /discount_shipping_check/,
    ],
    [
      "plafon de reducere pe transport",
      freeShipping({ maxDiscountMinor: 100 }),
      /discount_shipping_check/,
    ],
    ["plafon de transport 0", freeShipping({ maxShippingMinor: 0 }), /discount_shipping_check/],
    ["plafon de reducere 0", discountData({ maxDiscountMinor: 0 }), /discount_limits_check/],
    ["minim 0", discountData({ minSubtotalMinor: 0 }), /discount_limits_check/],
    ["limită totală 0", discountData({ usageLimit: 0 }), /discount_limits_check/],
    ["limită pe client 0", discountData({ usageLimitPerCustomer: 0 }), /discount_limits_check/],
    ["nume gol", discountData({ name: "  " }), /discount_name_check/],
    ["cod cu litere mici", discountData({ code: "vara10" }), /discount_code_check/],
    ["cod cu spațiu", discountData({ code: "VARA 10" }), /discount_code_check/],
    ["cod prea scurt", discountData({ code: "AB" }), /discount_code_check/],
    ["cod prea lung", discountData({ code: "A".repeat(41) }), /discount_code_check/],
    ["cod care începe cu liniuță", discountData({ code: "-VARA" }), /discount_code_check/],
  ])("%s: refuzat", async (_label, data, pattern) => {
    await rejects((tx) => create(tx, data), pattern);
  });

  it("sfârșitul egal cu începutul sau dinaintea lui: refuzat", async () => {
    const at = inDays(3);
    await rejects(
      (tx) => create(tx, discountData({ startsAt: at, endsAt: at })),
      /discount_interval_check/,
    );
    await rejects(
      (tx) => create(tx, discountData({ startsAt: inDays(3), endsAt: inDays(2) })),
      /discount_interval_check/,
    );
  });

  it("același cod de două ori: refuzat", async () => {
    const code = newCode();
    await rejects(async (tx) => {
      await create(tx, discountData({ code }));
      await create(tx, discountData({ code }));
    }, /Unique constraint|discount_code_key/);
  });

  it.each(["excludedProductIds", "excludedCategoryIds", "customerGroupIds", "freeShippingClasses"])(
    "lista %s nu poate fi nulă",
    async (column) => {
      await rejects(async (tx) => {
        const row = await create(tx, discountData());
        await tx.$executeRawUnsafe(`UPDATE discount SET "${column}" = NULL WHERE id = '${row.id}'`);
      }, /discount_lists_check/);
    },
  );
});

// ------------------------------------------------------------------------------------------------------------- comenzi

interface LineShape {
  total: number;
  coupon?: number;
  couponTax?: number;
  loyalty?: number;
  voucher?: number;
  gift?: boolean;
}

interface OrderShape {
  lines?: LineShape[];
  /** Abatere intenționată a TVA-ului comenzii, în bani. */
  taxOff?: number;
}

const SHIPPING = 2_000;

/** Comanda cu liniile ei, ca la puncte: totalul liniei rămâne dinaintea reducerilor. */
async function writeOrder(tx: TestTx, shape: OrderShape = {}) {
  const channel = await tx.salesChannel.create({ data: { code: `t_${uid()}`, name: "Canal" } });
  const lines = shape.lines ?? [{ total: 10_000 }];
  const couponTax = (l: LineShape) => l.couponTax ?? vat(l.coupon ?? 0);
  const subtotal = lines.reduce((sum, l) => sum + l.total, 0);
  const loyalty = lines.reduce((sum, l) => sum + (l.loyalty ?? 0), 0);
  const discount = loyalty + lines.reduce((sum, l) => sum + (l.coupon ?? 0), 0);
  const tax =
    lines.reduce((sum, l) => sum + vat(l.total) - couponTax(l) - vat(l.loyalty ?? 0), 0) +
    vat(SHIPPING) +
    (shape.taxOff ?? 0);
  const order = await tx.order.create({
    select: { id: true },
    data: {
      number: `T-${uid()}`,
      channelId: channel.id,
      email: "cupoane-schema@exemplu.test",
      phone: "0722000000",
      subtotalMinor: subtotal,
      discountMinor: discount,
      shippingMinor: SHIPPING,
      shippingTaxMinor: vat(SHIPPING),
      taxMinor: tax,
      totalMinor: subtotal - discount + SHIPPING,
      taxRateBps: RATE,
      shippingMethodCode: "courier",
      shippingSnapshot: {},
      paymentMethod: "cod",
      termsAcceptedAt: new Date(),
      termsConsentText: "Sunt de acord",
      termsConsentVersion: "t",
      idempotencyKey: randomUUID(),
      ...(loyalty > 0
        ? {
            loyaltyCustomerId: "u_cupoane",
            loyaltyPointsUsed: Math.floor(loyalty / 100),
            loyaltyPointValueMinor: 100,
            loyaltyVatMode: "base_reduced",
          }
        : {}),
    },
  });
  const lineIds: string[] = [];
  for (const [index, l] of lines.entries()) {
    const line = await tx.orderLine.create({
      select: { id: true },
      data: {
        orderId: order.id,
        sku: `K-${uid()}-${index}`,
        title: "Produs",
        quantity: 10_000n,
        unitSymbol: "buc",
        unitDecimals: 0,
        unitPriceMinor: l.total,
        lineTotalMinor: l.total,
        netMinor: l.total - vat(l.total),
        taxMinor: vat(l.total),
        taxRateBps: RATE,
        stockState: "in_stock",
        shippingClass: "standard",
        productSnapshot: {},
        loyaltyDiscountMinor: l.loyalty ?? 0,
        loyaltyDiscountTaxMinor: vat(l.loyalty ?? 0),
        voucherShareMinor: l.voucher ?? 0,
        couponDiscountMinor: l.coupon ?? 0,
        couponDiscountTaxMinor: couponTax(l),
        isGiftVoucher: l.gift ?? false,
        isDigital: l.gift ?? false,
      },
    });
    lineIds.push(line.id);
  }
  return { orderId: order.id, channelId: channel.id, lineIds, lineId: lineIds[0]! };
}

interface UsageShape {
  type?: string;
  percentBps?: number | null;
  amountMinor?: number | null;
  discountMinor?: number;
  shippingDiscountMinor?: number;
  status?: string;
  releasedAt?: Date | null;
  customerKey?: string;
}

async function writeUsage(tx: TestTx, orderId: string, over: UsageShape = {}, discountId?: string) {
  const discount = discountId ?? (await create(tx, discountData())).id;
  return tx.discountUsage.create({
    data: {
      discountId: discount,
      orderId,
      customerKey: "client@exemplu.test",
      code: "VARA10",
      type: "percent",
      percentBps: 1_000,
      discountMinor: 1_000,
      ...over,
    },
  });
}

/** O comandă cu un cupon de 10,00 lei și utilizarea lui. */
async function couponOrder(tx: TestTx, usage: UsageShape = {}) {
  const order = await writeOrder(tx, { lines: [{ total: 10_000, coupon: 1_000 }] });
  const row = await writeUsage(tx, order.orderId, usage);
  return { ...order, usageId: row.id };
}

describe("discount_usage: constrângeri", () => {
  it("utilizare activă și utilizare de transport gratuit: acceptate", async () => {
    await accepts((tx) => couponOrder(tx));
    await accepts(async (tx) => {
      const { orderId } = await writeOrder(tx);
      await writeUsage(tx, orderId, {
        type: "free_shipping",
        percentBps: null,
        discountMinor: 0,
        shippingDiscountMinor: 1_500,
      });
    });
  });

  it.each([
    ["stare necunoscută", { status: "folosit" }, /discount_usage_status_check/],
    ["activă cu moment de eliberare", { releasedAt: new Date() }, /discount_usage_status_check/],
    ["eliberată fără moment", { status: "released" }, /discount_usage_status_check/],
    ["nicio reducere", { discountMinor: 0 }, /discount_usage_amounts_check/],
    ["reducere negativă", { discountMinor: -1 }, /discount_usage_amounts_check/],
    [
      "procent cu transport acoperit",
      { shippingDiscountMinor: 100 },
      /discount_usage_amounts_check/,
    ],
    [
      "transport gratuit cu reducere pe produse",
      { type: "free_shipping", percentBps: null, shippingDiscountMinor: 100 },
      /discount_usage_amounts_check/,
    ],
    ["procent fără valoare", { percentBps: null }, /discount_usage_value_check/],
    ["sumă fixă fără sumă", { type: "fixed", percentBps: null }, /discount_usage_value_check/],
    ["cheia clientului goală", { customerKey: " " }, /discount_usage_customer_check/],
  ] as const)("%s: refuzată", async (_label, usage, pattern) => {
    await rejects((tx) => couponOrder(tx, usage), pattern);
  });

  it("a doua utilizare pe aceeași comandă: refuzată", async () => {
    await rejects(async (tx) => {
      const { orderId } = await couponOrder(tx);
      await writeUsage(tx, orderId);
    }, /Unique constraint|discount_usage_orderId_key/);
  });

  it("un cupon folosit nu se poate șterge", async () => {
    await rejects(async (tx) => {
      const { orderId } = await writeOrder(tx, { lines: [{ total: 10_000, coupon: 1_000 }] });
      const discount = await create(tx, discountData());
      await writeUsage(tx, orderId, {}, discount.id);
      await tx.discount.delete({ where: { id: discount.id } });
    }, /Foreign key constraint|discount_usage_discountId_fkey/);
  });

  it("o utilizare nu se șterge direct, doar odată cu comanda", async () => {
    await rejects(async (tx) => {
      const { usageId } = await couponOrder(tx);
      await tx.discountUsage.delete({ where: { id: usageId } });
    }, /discount_usage_frozen/);
    await accepts(async (tx) => {
      const { orderId, usageId } = await couponOrder(tx);
      await tx.order.delete({ where: { id: orderId } });
      expect(await tx.discountUsage.count({ where: { id: usageId } })).toBe(0);
    });
  });

  it("singura schimbare permisă: din activă în eliberată", async () => {
    await accepts(async (tx) => {
      const { usageId } = await couponOrder(tx);
      await tx.discountUsage.update({
        where: { id: usageId },
        data: { status: "released", releasedAt: new Date() },
      });
    });
  });

  it.each([
    ["reducerea", { discountMinor: 999 }],
    ["codul", { code: "ALTUL" }],
    ["cheia clientului", { customerKey: "altul@exemplu.test" }],
  ])("%s nu se modifică", async (_label, data) => {
    await rejects(async (tx) => {
      const { usageId } = await couponOrder(tx);
      await tx.discountUsage.update({ where: { id: usageId }, data });
    }, /discount_usage_frozen/);
  });

  it.each([
    ["înapoi în activă", { status: "active", releasedAt: null }],
    ["cu alt moment de eliberare", { releasedAt: inDays(-5) }],
  ])("o utilizare eliberată nu mai trece %s", async (_label, data) => {
    await rejects(async (tx) => {
      const { usageId } = await couponOrder(tx);
      await tx.discountUsage.update({
        where: { id: usageId },
        data: { status: "released", releasedAt: new Date() },
      });
      await tx.discountUsage.update({ where: { id: usageId }, data });
    }, /discount_usage_frozen/);
  });
});

describe("cart_discount", () => {
  const cart = (tx: TestTx) => tx.cart.create({ data: { tokenHash: uid(), expiresAt: inDays(1) } });

  it("un singur cod pe coș", async () => {
    await rejects(async (tx) => {
      const { id } = await cart(tx);
      const one = await create(tx, discountData());
      const two = await create(tx, discountData());
      await tx.cartDiscount.create({ data: { cartId: id, discountId: one.id } });
      await tx.cartDiscount.create({ data: { cartId: id, discountId: two.id } });
    }, /Unique constraint|cart_discount_pkey/);
  });

  it("dispare odată cu coșul sau cu cuponul nefolosit", async () => {
    await accepts(async (tx) => {
      const first = await cart(tx);
      const second = await cart(tx);
      const discount = await create(tx, discountData());
      await tx.cartDiscount.create({ data: { cartId: first.id, discountId: discount.id } });
      await tx.cartDiscount.create({ data: { cartId: second.id, discountId: discount.id } });
      await tx.cart.delete({ where: { id: first.id } });
      expect(await tx.cartDiscount.count({ where: { discountId: discount.id } })).toBe(1);
      await tx.discount.delete({ where: { id: discount.id } });
      expect(await tx.cartDiscount.count({ where: { cartId: second.id } })).toBe(0);
    });
  });
});

// ------------------------------------------------------------------------------------------- coloanele de pe linia comenzii

describe("order_line: partea de cupon", () => {
  it("e 0 implicit", async () => {
    await accepts(async (tx) => {
      const { lineId } = await writeOrder(tx);
      const line = await tx.orderLine.findUniqueOrThrow({ where: { id: lineId } });
      expect([line.couponDiscountMinor, line.couponDiscountTaxMinor]).toEqual([0, 0]);
    });
  });

  it("cuponul și punctele pot acoperi exact linia", async () => {
    await accepts(async (tx) => {
      const { orderId } = await writeOrder(tx, {
        lines: [{ total: 10_000, coupon: 6_000, loyalty: 4_000 }],
      });
      await writeUsage(tx, orderId, { discountMinor: 6_000 });
    });
  });

  it.each([
    [
      "cupon negativ",
      { total: 10_000, coupon: -1, couponTax: 0 },
      /order_line_coupon(_tax)?_check/,
    ],
    ["cupon peste valoarea liniei", { total: 10_000, coupon: 10_001 }, /order_line_coupon_check/],
    [
      "cupon + puncte peste linie",
      { total: 10_000, coupon: 6_001, loyalty: 4_000 },
      /order_line_coupon_check/,
    ],
    [
      "cupon + voucher peste linie",
      { total: 10_000, coupon: 6_001, voucher: 4_000 },
      /order_line_coupon_check/,
    ],
    [
      "cupon pe cumpărarea unui voucher cadou",
      { total: 10_000, coupon: 100, gift: true },
      /order_line_coupon_check/,
    ],
    [
      "TVA de cupon negativ",
      { total: 10_000, coupon: 100, couponTax: -1 },
      /order_line_coupon_tax_check/,
    ],
    [
      "TVA de cupon peste reducere",
      { total: 10_000, coupon: 100, couponTax: 101 },
      /order_line_coupon_tax_check/,
    ],
    [
      "TVA setat fără reducere (una setată, una zero)",
      { total: 10_000, couponTax: 1 },
      /order_line_coupon_tax_check/,
    ],
  ] as const)("%s: refuzat", async (_label, line, pattern) => {
    // a doua linie, validă, ține sumele comenzii în regulă: refuzul vine de la linia testată, nu de la comandă
    await rejects(
      (tx) => writeOrder(tx, { lines: [line, { total: 10_000, coupon: 100 }] }),
      pattern,
    );
  });

  it.each(["couponDiscountMinor", "couponDiscountTaxMinor"])(
    "%s nu poate fi nulă (una setată, una nulă)",
    async (column) => {
      await rejects(async (tx) => {
        const { lineId } = await couponOrder(tx);
        await tx.$executeRawUnsafe(
          `UPDATE order_line SET "${column}" = NULL WHERE id = '${lineId}'`,
        );
      }, /null|snapshot imuabil/i);
    },
  );

  it.each([
    ["couponDiscountMinor", { couponDiscountMinor: 999 }],
    ["couponDiscountTaxMinor", { couponDiscountTaxMinor: 0 }],
  ])("%s e imuabilă", async (_label, data) => {
    await rejects(async (tx) => {
      const { lineId } = await couponOrder(tx);
      await tx.orderLine.update({ where: { id: lineId }, data });
    }, /instantaneul cuponului/);
  });
});

describe("cuponul de pe linii = cuponul din utilizare (verificat la COMMIT)", () => {
  it("reducere pe linii fără utilizare: refuzată", async () => {
    await rejects(
      (tx) => writeOrder(tx, { lines: [{ total: 10_000, coupon: 1_000 }] }),
      /coupon_totals_integrity/,
    );
  });

  it.each([999, 1_001])("utilizare cu %i bani pentru 1000 pe linii: refuzată", async (amount) => {
    await rejects((tx) => couponOrder(tx, { discountMinor: amount }), /coupon_totals_integrity/);
  });

  it("utilizare pe produse fără nicio reducere pe linii: refuzată", async () => {
    await rejects(async (tx) => {
      const { orderId } = await writeOrder(tx);
      await writeUsage(tx, orderId);
    }, /coupon_totals_integrity/);
  });

  it("suma pe mai multe linii: acceptată", async () => {
    await accepts(async (tx) => {
      const { orderId } = await writeOrder(tx, {
        lines: [{ total: 10_000, coupon: 600 }, { total: 5_000, coupon: 400 }, { total: 100 }],
      });
      await writeUsage(tx, orderId);
    });
  });
});

// ----------------------------------------------------------------------------------- verificarea totalurilor comenzii

const WRONG_TAX = /TVA-ul \(\d+\) nu e suma TVA-urilor pe linii .* reducerilor de pe linii/;

/** Salvează DEFINITIV comanda, cu utilizarea ei (verificările rulează la COMMIT); curățarea e în `afterAll`. */
async function save(shape: OrderShape): Promise<string> {
  const coupon = (shape.lines ?? []).reduce((sum, l) => sum + (l.coupon ?? 0), 0);
  const saved = await db.$transaction(async (tx) => {
    const order = await writeOrder(tx, shape);
    let discountId: string | null = null;
    if (coupon > 0) {
      discountId = (await create(tx, discountData())).id;
      await writeUsage(tx, order.orderId, { discountMinor: coupon }, discountId);
    }
    return { ...order, discountId };
  });
  committed.orders.push(saved.orderId);
  committed.channels.push(saved.channelId);
  if (saved.discountId) committed.discounts.push(saved.discountId);
  return saved.orderId;
}

describe("order_totals_integrity: din TVA-ul liniilor se scade și TVA-ul cuponului", () => {
  it("fără cupon, rezultatul e cel de dinainte: corect trece, greșit cu un ban cade", async () => {
    await save({ lines: [{ total: 10_000 }, { total: 333 }] });
    await save({ lines: [{ total: 10_000, loyalty: 3_300 }] });
    await expect(save({ lines: [{ total: 10_000 }], taxOff: 1 })).rejects.toThrow(WRONG_TAX);
    await expect(save({ lines: [{ total: 10_000 }], taxOff: -1 })).rejects.toThrow(WRONG_TAX);
  });

  it("cu cupon: salvată definitiv, iar TVA-ul pe produse scade cu TVA-ul cuponului", async () => {
    const id = await save({ lines: [{ total: 10_000, coupon: 1_000 }] });
    const row = await db.order.findUniqueOrThrow({ where: { id } });
    expect(row.taxMinor - row.shippingTaxMinor).toBe(vat(10_000) - vat(1_000));
  });

  it("cu cupon și puncte pe aceeași linie: salvată definitiv", async () => {
    await save({ lines: [{ total: 10_000, coupon: 1_000, loyalty: 3_300 }] });
  });

  it.each([1, -1])("cu cupon, TVA-ul comenzii greșit cu %i ban: refuzată", async (taxOff) => {
    await expect(save({ lines: [{ total: 10_000, coupon: 1_000 }], taxOff })).rejects.toThrow(
      WRONG_TAX,
    );
  });

  it("TVA-ul comenzii calculat FĂRĂ cupon: refuzată", async () => {
    await expect(
      save({ lines: [{ total: 10_000, coupon: 1_000 }], taxOff: vat(1_000) }),
    ).rejects.toThrow(WRONG_TAX);
  });

  it("funcția diferă de cea din Faza 15b doar prin cele două schimbări aprobate", async () => {
    const [row] = await db.$queryRaw<{ src: string }[]>`
      SELECT prosrc AS src FROM pg_proc WHERE proname = 'order_totals_integrity'`;
    const before = readFileSync(
      fileURLToPath(
        new URL(
          "../../../db/prisma/migrations/20261126100000_loyalty/migration.sql",
          import.meta.url,
        ),
      ),
      "utf8",
    );
    const lines = (text: string) => text.replaceAll("\r\n", "\n").trim();
    const body = /FUNCTION "order_totals_integrity"\(\) RETURNS trigger AS \$\$([\s\S]*?)\$\$/.exec(
      before,
    )?.[1];
    const approved = lines(body ?? "")
      .replace(
        'COALESCE(sum("loyaltyDiscountTaxMinor"), 0)',
        'COALESCE(sum("loyaltyDiscountTaxMinor" + "couponDiscountTaxMinor"), 0)',
      )
      .replace("reducerilor din puncte", "reducerilor de pe linii");
    expect(lines(row!.src)).toBe(approved);
  });

  it("triggerele amânate sunt aceleași două, tot amânate", async () => {
    const rows = await db.$queryRaw<{ name: string; deferred: boolean }[]>`
      SELECT t.tgname AS name, t.tginitdeferred AS deferred FROM pg_trigger t
      JOIN pg_proc p ON p.oid = t.tgfoid WHERE p.proname = 'order_totals_integrity' ORDER BY 1`;
    expect(rows).toEqual([
      { name: "customer_order_totals_trg", deferred: true },
      { name: "order_line_totals_trg", deferred: true },
    ]);
  });
});
