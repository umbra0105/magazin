import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { vatFromGross } from "@ecom/shared";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";

/**
 * Faza 15c, schema voucherelor, pe Postgres real. Fiecare constrângere are un test care o încalcă, iar CHECK-urile compuse au și
 * cazul «una setată, una nulă» (un CHECK cu rezultat NULL TRECE). O instrucțiune refuzată anulează tranzacția Postgres, de aceea
 * fiecare refuz e ULTIMA operație a tranzacției lui. Fără date de seed: totul se creează aici.
 *
 * Cele cinci CHECK-uri ÎNLOCUITE (autorizate de utilizator la 2026-11-30: metoda de plată, rezervarea și termenul de
 * reîncercare de pe `customer_order`; tipul și sursa liniei de pe `invoice_line`) au dovada că regula nouă e o EXTINDERE: pe
 * toate combinațiile de valori, tot ce trecea de regula veche trece și de cea nouă, iar cazurile noi sunt EXACT cele autorizate.
 * Comenzile cu voucher se verifică și SALVATE DEFINITIV (triggerele amânate rulează la COMMIT), cu curățare explicită.
 */
const db = getDb();
const committed: { orders: string[]; channels: string[]; vouchers: string[] } = {
  orders: [],
  channels: [],
  vouchers: [],
};

afterAll(async () => {
  await db.order.deleteMany({ where: { id: { in: committed.orders } } });
  // ștergerea voucherului ia cu el registrul (cascadă); aplicația nu șterge niciodată un voucher
  await db.voucher.deleteMany({ where: { id: { in: committed.vouchers } } });
  await db.salesChannel.deleteMany({ where: { id: { in: committed.channels } } });
  await db.$disconnect();
});

const uid = (): string => randomUUID().replaceAll("-", "").slice(0, 12);
const inDays = (days: number): Date => new Date(Date.now() + days * 86_400_000);
const RATE = 2100;
const vat = (gross: number): number => vatFromGross(gross, RATE);

const rejects = async (fn: (tx: TestTx) => Promise<unknown>, pattern?: RegExp): Promise<void> => {
  const run = inRolledBackTransaction(db, async (tx) => {
    await fn(tx);
    // verificările amânate până la COMMIT rulează acum (tranzacția se anulează oricum)
    await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  });
  if (pattern) await expect(run).rejects.toThrow(pattern);
  else await expect(run).rejects.toThrow();
};

const accepts = (fn: (tx: TestTx) => Promise<unknown>) =>
  inRolledBackTransaction(db, async (tx) => {
    await fn(tx);
    await tx.$executeRawUnsafe("SET CONSTRAINTS ALL IMMEDIATE");
  });

// ------------------------------------------------------------------------------------------------------------- vouchere

const code = (): string => `T${uid().toUpperCase()}${uid().toUpperCase()}`.slice(0, 20);

const voucherData = (over: Record<string, unknown> = {}) => ({
  code: code(),
  initialValueMinor: 20_000,
  expiresAt: inDays(365),
  ...over,
});

interface Row {
  orderId?: string | null;
  reason?: string | null;
  actorId?: string | null;
  key?: string;
  balanceAfterMinor?: number;
}

/** Un rând de registru; pentru tipurile de comandă primește un `orderId`, iar ajustarea și anularea au motiv și actor. */
function entry(tx: TestTx, voucherId: string, type: string, amountMinor: number, extra: Row = {}) {
  const ofOrder = ["redeem", "release", "refund"].includes(type);
  const admin = ["adjust", "cancel"].includes(type);
  return tx.voucherTransaction.create({
    data: {
      voucherId,
      type,
      amountMinor,
      orderId: extra.orderId === undefined ? (ofOrder ? `o_${uid()}` : null) : extra.orderId,
      reason: extra.reason === undefined ? (admin ? "eroare de emitere" : null) : extra.reason,
      actorId: extra.actorId === undefined ? (admin ? "u_admin" : null) : extra.actorId,
      idempotencyKey: extra.key ?? randomUUID(),
      ...(extra.balanceAfterMinor !== undefined
        ? { balanceAfterMinor: extra.balanceAfterMinor }
        : {}),
    },
  });
}

/** Un voucher emis (rândul `issue` îi pune soldul). */
async function issued(tx: TestTx, initial = 20_000, over: Record<string, unknown> = {}) {
  const voucher = await tx.voucher.create({
    data: voucherData({ initialValueMinor: initial, ...over }),
  });
  await entry(tx, voucher.id, "issue", initial);
  return voucher.id;
}

const stateOf = async (tx: TestTx, id: string) => {
  const row = await tx.voucher.findUniqueOrThrow({ where: { id } });
  return { balanceMinor: row.balanceMinor, status: row.status };
};

// ------------------------------------------------------------------------------------------------------------- comenzi

interface LineShape {
  total: number;
  share?: number;
  loyalty?: number;
  isDigital?: boolean;
  isGiftVoucher?: boolean;
  email?: string | null;
  message?: string | null;
}

interface OrderShape {
  method?: "cod" | "bank_transfer" | "card" | "voucher";
  lines?: LineShape[];
  shipping?: number;
  voucherId?: string | null;
  amount?: number;
  shippingShare?: number;
  points?: number;
  reservation?: Date | null;
  deadline?: Date | null;
  consent?: { at: Date | null; text: string | null; version: string | null };
}

/** O comandă cu liniile ei; câmpurile voucherului sunt exact cele cerute de test. */
async function writeOrder(tx: TestTx, shape: OrderShape = {}) {
  const channel = await tx.salesChannel.create({ data: { code: `t_${uid()}`, name: "Canal" } });
  const method = shape.method ?? "bank_transfer";
  const lines = shape.lines ?? [{ total: 30_000 }];
  const shipping = shape.shipping ?? 2_000;
  const subtotal = lines.reduce((sum, l) => sum + l.total, 0);
  const loyalty = lines.reduce((sum, l) => sum + (l.loyalty ?? 0), 0);
  const total = subtotal - loyalty + shipping;
  const amount = shape.amount ?? 0;
  const needsReservation = method === "card" || method === "bank_transfer";
  const order = await tx.order.create({
    select: { id: true },
    data: {
      number: `T-${uid()}`,
      channelId: channel.id,
      email: "voucher-schema@exemplu.test",
      phone: "0722000000",
      subtotalMinor: subtotal,
      discountMinor: loyalty,
      shippingMinor: shipping,
      shippingTaxMinor: vat(shipping),
      taxMinor:
        lines.reduce((sum, l) => sum + vat(l.total) - vat(l.loyalty ?? 0), 0) + vat(shipping),
      totalMinor: total,
      taxRateBps: RATE,
      shippingMethodCode: "courier",
      shippingSnapshot: {},
      paymentMethod: method,
      termsAcceptedAt: new Date(),
      termsConsentText: "Sunt de acord",
      termsConsentVersion: "t",
      idempotencyKey: randomUUID(),
      reservationExpiresAt:
        shape.reservation === undefined ? (needsReservation ? inDays(3) : null) : shape.reservation,
      paymentRetryDeadlineAt:
        shape.deadline === undefined ? (method === "card" ? inDays(1) : null) : shape.deadline,
      voucherId: shape.voucherId ?? null,
      voucherAmountMinor: amount,
      voucherShippingMinor: shape.shippingShare ?? 0,
      ...(shape.points
        ? {
            loyaltyCustomerId: "u_voucher_schema",
            loyaltyPointsUsed: shape.points,
            loyaltyPointValueMinor: 100,
            loyaltyVatMode: "base_reduced",
          }
        : {}),
      ...(shape.consent
        ? {
            voucherConsentAt: shape.consent.at,
            voucherConsentText: shape.consent.text,
            voucherConsentVersion: shape.consent.version,
          }
        : {}),
    },
  });
  const lineIds: string[] = [];
  for (const [index, l] of lines.entries()) {
    const created = await tx.orderLine.create({
      select: { id: true },
      data: {
        orderId: order.id,
        sku: `SKU-${index}-${uid()}`,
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
        isDigital: l.isDigital ?? false,
        isGiftVoucher: l.isGiftVoucher ?? false,
        giftRecipientEmail: l.email ?? null,
        giftMessage: l.message ?? null,
        voucherShareMinor: l.share ?? 0,
        loyaltyDiscountMinor: l.loyalty ?? 0,
        loyaltyDiscountTaxMinor: vat(l.loyalty ?? 0),
      },
    });
    lineIds.push(created.id);
  }
  return { orderId: order.id, channelId: channel.id, lineIds, total };
}

/** Comandă cu 300,00 lei produse + 20,00 transport, din care 200,00 din voucher (în întregime pe produs). */
const partly = (voucherId: string): OrderShape => ({
  method: "bank_transfer",
  voucherId,
  amount: 20_000,
  lines: [{ total: 30_000, share: 20_000 }],
});

// -------------------------------------------------------------------------------------------------------- extinderile

/** Textul expresiei unei constrângeri din bază, fără cuvântul `CHECK`; constrângerea trebuie validată pe rândurile existente. */
async function checkExpression(tx: TestTx, name: string): Promise<string> {
  const rows = await tx.$queryRawUnsafe<{ def: string; validated: boolean }[]>(
    `SELECT pg_get_constraintdef(oid) AS def, convalidated AS validated FROM pg_constraint WHERE conname = '${name}'`,
  );
  expect(rows, name).toHaveLength(1);
  expect(rows[0]!.validated, `${name} validată pe rândurile existente`).toBe(true);
  return rows[0]!.def.replace(/^CHECK\s+/, "");
}

async function passing(tx: TestTx, grid: string, expression: string): Promise<string[]> {
  const rows = await tx.$queryRawUnsafe<{ row: string }[]>(
    `SELECT t::text AS row FROM (${grid}) AS t WHERE COALESCE((${expression}), true) ORDER BY 1`,
  );
  return rows.map((r) => r.row);
}

const nullable = (values: string[], type: string) =>
  `(VALUES ${["NULL", ...values].map((v) => `(${v}::${type})`).join(", ")})`;

const ORDER_GRID = `SELECT m.v AS "paymentMethod", r.v AS "reservationExpiresAt", d.v AS "paymentRetryDeadlineAt"
  FROM (VALUES ('cod'), ('bank_transfer'), ('card'), ('voucher'), ('altceva')) AS m(v),
    ${nullable(["now()"], "timestamp")} AS r(v), ${nullable(["now()"], "timestamp")} AS d(v)`;
const INVOICE_GRID = `SELECT k.v AS "kind", o.v AS "orderLineId", s.v AS "sku"
  FROM (VALUES ('product'), ('shipping'), ('cod_fee'), ('discount'), ('voucher'), ('altceva')) AS k(v),
    ${nullable(["'linie'"], "text")} AS o(v), ${nullable(["'SKU'"], "text")} AS s(v)`;

const OLD = {
  customer_order_payment_method_check: `"paymentMethod" IN ('cod', 'bank_transfer', 'card')`,
  customer_order_reservation_check: `("paymentMethod" = 'cod' AND "reservationExpiresAt" IS NULL)
    OR ("paymentMethod" = 'bank_transfer' AND "reservationExpiresAt" IS NOT NULL)
    OR ("paymentMethod" = 'card' AND "reservationExpiresAt" IS NOT NULL)`,
  customer_order_retry_deadline_check: `("paymentMethod" = 'card' AND "paymentRetryDeadlineAt" IS NOT NULL)
    OR ("paymentMethod" IN ('cod', 'bank_transfer') AND "paymentRetryDeadlineAt" IS NULL)`,
  invoice_line_kind_check: `"kind" IN ('product', 'shipping', 'cod_fee', 'discount')`,
  invoice_line_source_check: `("kind" = 'product' AND "orderLineId" IS NOT NULL AND "sku" IS NOT NULL)
    OR ("kind" IN ('shipping', 'cod_fee') AND "orderLineId" IS NULL AND "sku" IS NULL)
    OR ("kind" = 'discount' AND "orderLineId" IS NOT NULL AND "sku" IS NULL)`,
} as const;

describe("cele cinci CHECK-uri înlocuite sunt doar extinderi", () => {
  it.each([
    [
      "customer_order_payment_method_check",
      ORDER_GRID,
      (row: string) => row.startsWith("(voucher,"),
    ],
    // singurul caz nou: metoda «voucher» fără rezervare
    ["customer_order_reservation_check", ORDER_GRID, (row: string) => /^\(voucher,,/.test(row)],
    // singurul caz nou: metoda «voucher» fără termen de reîncercare
    [
      "customer_order_retry_deadline_check",
      ORDER_GRID,
      (row: string) => /^\(voucher,.*,\)$/.test(row),
    ],
    ["invoice_line_kind_check", INVOICE_GRID, (row: string) => row.startsWith("(voucher,")],
    // singurul caz nou: linia de voucher fără SKU (cu linie de comandă la produs, fără ea la transport)
    [
      "invoice_line_source_check",
      INVOICE_GRID,
      (row: string) => /^\(voucher,(linie)?,\)$/.test(row),
    ],
  ] as const)(
    "%s: nimic din ce trecea nu e respins, iar noutățile sunt doar cele autorizate",
    async (name, grid, isNew) => {
      await accepts(async (tx) => {
        const now = await passing(tx, grid, await checkExpression(tx, name));
        const before = await passing(tx, grid, OLD[name]);
        expect(before.filter((r) => !now.includes(r))).toEqual([]);
        const added = now.filter((r) => !before.includes(r));
        expect(added.length).toBeGreaterThan(0);
        expect(added.filter((r) => !isNew(r))).toEqual([]);
      });
    },
  );

  it("metoda «voucher»: fără rezervare și fără termen de reîncercare", async () => {
    const full = (voucherId: string, over: OrderShape = {}): OrderShape => ({
      method: "voucher",
      voucherId,
      amount: 32_000,
      shippingShare: 2_000,
      lines: [{ total: 30_000, share: 30_000 }],
      ...over,
    });
    await accepts(async (tx) => {
      await writeOrder(tx, full(await issued(tx, 50_000)));
    });
    await rejects(async (tx) => {
      await writeOrder(tx, full(await issued(tx, 50_000), { reservation: inDays(1) }));
    }, /customer_order_reservation_check/);
    await rejects(async (tx) => {
      await writeOrder(tx, full(await issued(tx, 50_000), { deadline: inDays(1) }));
    }, /customer_order_retry_deadline_check/);
  });

  it("regulile vechi ale celorlalte metode rămân", async () => {
    await rejects(async (tx) => {
      await writeOrder(tx, { method: "card", reservation: null });
    }, /customer_order_reservation_check/);
    await rejects(async (tx) => {
      await writeOrder(tx, { method: "cod", reservation: inDays(1) });
    }, /customer_order_reservation_check/);
    await rejects(async (tx) => {
      await writeOrder(tx, { method: "bank_transfer", deadline: inDays(1) });
    }, /customer_order_retry_deadline_check/);
    await rejects(async (tx) => {
      await writeOrder(tx, { method: "altceva" as never });
    });
  });
});

// -------------------------------------------------------------------------------------------- coloanele comenzii

describe("voucherul pe comandă (CHECK-uri noi pe coloanele noi)", () => {
  it("fără voucher, comanda e ca înainte (toate coloanele noi pe valorile implicite)", async () => {
    await accepts(async (tx) => {
      const { orderId } = await writeOrder(tx, { method: "cod" });
      expect(await tx.order.findUniqueOrThrow({ where: { id: orderId } })).toMatchObject({
        voucherId: null,
        voucherAmountMinor: 0,
        voucherShippingMinor: 0,
        voucherConsentAt: null,
      });
    });
  });

  it("voucher parțial cu card sau transfer: acceptat", async () => {
    for (const method of ["card", "bank_transfer"] as const) {
      await accepts(async (tx) => {
        await writeOrder(tx, { ...partly(await issued(tx)), method });
      });
    }
  });

  it.each([
    [
      "sumă fără voucher (una setată, una nulă)",
      () => ({ voucherId: null, amount: 100, lines: [{ total: 30_000, share: 100 }] }),
    ],
    ["voucher fără sumă (una setată, una nulă)", (id: string) => ({ voucherId: id, amount: 0 })],
    ["parte de transport fără voucher", () => ({ shippingShare: 1 })],
    ["suma negativă", (id: string) => ({ voucherId: id, amount: -1 })],
    [
      "suma peste total",
      (id: string) => ({
        voucherId: id,
        amount: 32_001,
        shippingShare: 2_001,
        lines: [{ total: 30_000, share: 30_000 }],
      }),
    ],
    [
      "partea de transport peste transport",
      (id: string) => ({
        voucherId: id,
        amount: 20_000,
        shippingShare: 2_001,
        lines: [{ total: 30_000, share: 17_999 }],
      }),
    ],
    [
      "partea de transport peste sumă",
      (id: string) => ({ voucherId: id, amount: 100, shippingShare: 101 }),
    ],
    [
      "partea de transport negativă",
      (id: string) => ({
        voucherId: id,
        amount: 100,
        shippingShare: -1,
        lines: [{ total: 30_000, share: 101 }],
      }),
    ],
  ])("refuză: %s", async (_name, shape) => {
    await rejects(async (tx) => {
      const id = await issued(tx, 50_000);
      await writeOrder(tx, shape(id) as OrderShape);
    }, /customer_order_voucher_amount_check|order_line_voucher/);
  });

  it("metoda «voucher» înseamnă acoperire integrală, și invers", async () => {
    await rejects(async (tx) => {
      await writeOrder(tx, { ...partly(await issued(tx)), method: "voucher", reservation: null });
    }, /customer_order_voucher_method_check/);
    await rejects(async (tx) => {
      await writeOrder(tx, {
        method: "bank_transfer",
        voucherId: await issued(tx, 50_000),
        amount: 32_000,
        shippingShare: 2_000,
        lines: [{ total: 30_000, share: 30_000 }],
      });
    }, /customer_order_voucher_method_check/);
    await rejects(async (tx) => {
      await writeOrder(tx, { method: "voucher" });
    }, /customer_order_voucher_method_check/);
  });

  it("rambursul nu merge cu voucher", async () => {
    await rejects(async (tx) => {
      await writeOrder(tx, { ...partly(await issued(tx)), method: "cod" });
    }, /customer_order_voucher_cod_check/);
  });

  it("pe aceeași comandă fie puncte, fie voucher (și în bază)", async () => {
    await accepts(async (tx) => {
      await writeOrder(tx, { points: 10, lines: [{ total: 30_000, loyalty: 1_000 }] });
    });
    await rejects(async (tx) => {
      await writeOrder(tx, {
        ...partly(await issued(tx)),
        points: 10,
        lines: [{ total: 30_000, loyalty: 1_000, share: 20_000 }],
      });
    }, /customer_order_voucher_points_check/);
  });

  it("bifa voucherului: toate trei sau niciuna", async () => {
    const at = new Date();
    await accepts(async (tx) => {
      await writeOrder(tx, { consent: { at, text: "text", version: "v1" } });
    });
    for (const consent of [
      { at: null, text: "text", version: "v1" },
      { at, text: null, version: "v1" },
      { at, text: "text", version: null },
      { at, text: "  ", version: "v1" },
      { at, text: "text", version: "" },
    ]) {
      await rejects(async (tx) => {
        await writeOrder(tx, { consent });
      }, /customer_order_voucher_consent_check/);
    }
  });

  it.each([
    ["voucherAmountMinor", 19_999],
    ["voucherShippingMinor", 1],
    ["voucherId", null],
    ["voucherConsentText", "alt text"],
  ])("`%s` e imuabil după plasare", async (column, value) => {
    await rejects(async (tx) => {
      const { orderId } = await writeOrder(tx, {
        ...partly(await issued(tx)),
        consent: { at: new Date(), text: "text", version: "v1" },
      });
      await tx.order.update({ where: { id: orderId }, data: { [column]: value } });
    }, /instantaneul voucherului/);
  });

  it("starea comenzii se poate schimba (triggerul nou nu blochează restul)", async () => {
    await accepts(async (tx) => {
      const { orderId } = await writeOrder(tx, partly(await issued(tx)));
      await tx.order.update({ where: { id: orderId }, data: { adminNote: "notă" } });
    });
  });
});

describe("voucherul pe linia comenzii", () => {
  it("o linie de voucher cadou: digitală, fără parte de voucher, cu destinatar și mesaj", async () => {
    await accepts(async (tx) => {
      await writeOrder(tx, {
        lines: [
          {
            total: 20_000,
            isDigital: true,
            isGiftVoucher: true,
            email: "d@exemplu.test",
            message: "La mulți ani",
          },
        ],
      });
    });
    // după anonimizare, destinatarul poate lipsi
    await accepts(async (tx) => {
      await writeOrder(tx, { lines: [{ total: 20_000, isDigital: true, isGiftVoucher: true }] });
    });
  });

  it.each([
    [
      "o linie de voucher care nu e digitală",
      { total: 20_000, isGiftVoucher: true },
      /order_line_gift_voucher_check/,
    ],
    [
      "un voucher plătit cu voucher",
      { total: 20_000, isDigital: true, isGiftVoucher: true, share: 1 },
      /order_line_voucher_share_check/,
    ],
    [
      "destinatar pe o linie obișnuită (una setată, una nulă)",
      { total: 20_000, email: "d@exemplu.test" },
      /order_line_gift_voucher_check/,
    ],
    [
      "mesaj pe o linie obișnuită (una setată, una nulă)",
      { total: 20_000, message: "salut" },
      /order_line_gift_voucher_check/,
    ],
    [
      "mesaj de 501 caractere",
      { total: 20_000, isDigital: true, isGiftVoucher: true, message: "a".repeat(501) },
      /order_line_gift_voucher_check/,
    ],
    ["parte de voucher negativă", { total: 20_000, share: -1 }, /order_line_voucher_share_check/],
    [
      "parte de voucher peste linie",
      { total: 20_000, share: 20_001 },
      /order_line_voucher_share_check/,
    ],
  ] as const)("refuză: %s", async (_name, line, pattern) => {
    await rejects(async (tx) => {
      await writeOrder(tx, { lines: [line] });
    }, pattern);
  });

  it("partea de voucher nu depășește ce a rămas din linie după puncte", async () => {
    await rejects(async (tx) => {
      await writeOrder(tx, { lines: [{ total: 20_000, loyalty: 1_000, share: 19_001 }] });
    }, /order_line_voucher_share_check/);
  });

  it("suma părților de pe linii și de pe transport e suma voucherului (verificată la COMMIT)", async () => {
    await accepts(async (tx) => {
      await writeOrder(tx, {
        voucherId: await issued(tx),
        amount: 20_000,
        shippingShare: 1_250,
        lines: [{ total: 30_000, share: 18_750 }],
      });
    });
    for (const share of [18_749, 18_751]) {
      await rejects(async (tx) => {
        await writeOrder(tx, {
          voucherId: await issued(tx),
          amount: 20_000,
          shippingShare: 1_250,
          lines: [{ total: 30_000, share }],
        });
      }, /voucher_totals_integrity/);
    }
    // o parte pe linie la o comandă fără voucher
    await rejects(async (tx) => {
      await writeOrder(tx, { lines: [{ total: 30_000, share: 5 }] });
    }, /voucher_totals_integrity/);
  });

  it.each([
    ["voucherShareMinor", 1],
    ["isGiftVoucher", false],
    ["giftRecipientEmail", "altul@exemplu.test"],
    ["giftMessage", "alt mesaj"],
  ])("`%s` de pe linie nu se schimbă", async (column, value) => {
    await rejects(async (tx) => {
      const { lineIds } = await writeOrder(tx, {
        lines: [
          {
            total: 20_000,
            isDigital: true,
            isGiftVoucher: true,
            email: "d@exemplu.test",
            message: "salut",
          },
        ],
      });
      await tx.orderLine.update({ where: { id: lineIds[0]! }, data: { [column]: value } });
    }, /instantaneul voucherului/);
  });

  it("destinatarul și mesajul se pot doar anonimiza (golire)", async () => {
    await accepts(async (tx) => {
      const { lineIds } = await writeOrder(tx, {
        lines: [
          {
            total: 20_000,
            isDigital: true,
            isGiftVoucher: true,
            email: "d@exemplu.test",
            message: "salut",
          },
        ],
      });
      await tx.orderLine.update({
        where: { id: lineIds[0]! },
        data: { giftRecipientEmail: null, giftMessage: null },
      });
    });
  });
});

describe("factura: linia de voucher", () => {
  const invoiceLine = async (tx: TestTx, data: Record<string, unknown>) => {
    const { orderId } = await writeOrder(tx);
    const invoice = await tx.invoice.create({
      data: { orderId, kind: "invoice", docKey: "invoice", totalMinor: 100, taxMinor: 17 },
    });
    await tx.invoiceLine.create({
      data: {
        invoiceId: invoice.id,
        position: 1,
        kind: "voucher",
        title: "Utilizare voucher cadou …ABCD",
        unitName: "buc",
        quantityTicks: 10_000n,
        unitPriceMinor: 100,
        lineTotalMinor: 100,
        netMinor: 83,
        taxMinor: 17,
        taxRateBps: RATE,
        ...data,
      },
    });
  };

  it("acceptată cu sau fără linie de comandă (transport), niciodată cu SKU", async () => {
    await accepts((tx) => invoiceLine(tx, { orderLineId: "linie" }));
    await accepts((tx) => invoiceLine(tx, { orderLineId: null }));
    await rejects((tx) => invoiceLine(tx, { sku: "SKU" }), /invoice_line_source_check/);
    await rejects(
      (tx) => invoiceLine(tx, { kind: "altceva" }),
      /invoice_line_kind_check|invoice_line_source_check/,
    );
  });

  it("sumele rămân pozitive în bază (semnul îl dă tipul)", async () => {
    await rejects(
      (tx) => invoiceLine(tx, { lineTotalMinor: -100, netMinor: -83, taxMinor: -17 }),
      /invoice_line_amounts_check/,
    );
  });
});

describe("retur: partea de voucher", () => {
  const returnWith = async (tx: TestTx, data: Record<string, unknown>, share = 0) => {
    const { orderId, lineIds } = await writeOrder(tx);
    const user = await tx.user.create({
      data: { id: `u_${uid()}`, name: "Client", email: `r-${uid()}@exemplu.test` },
    });
    const ret = await tx.returnRequest.create({
      data: { orderId, userId: user.id, clientKey: randomUUID(), ...data },
    });
    await tx.returnItem.create({
      data: {
        returnId: ret.id,
        orderLineId: lineIds[0]!,
        requestedQty: 10_000n,
        reasonCode: "changed_mind",
        voucherShareMinor: share,
      },
    });
  };

  it("acceptă partea de voucher, cu transport și parte nerestituită în limitele ei", async () => {
    await accepts((tx) =>
      returnWith(
        tx,
        { voucherMinor: 500, voucherShippingMinor: 100, voucherForfeitedMinor: 500 },
        400,
      ),
    );
  });

  it.each([
    [{ voucherMinor: -1 }],
    [{ voucherMinor: 100, voucherShippingMinor: 101 }],
    [{ voucherMinor: 100, voucherForfeitedMinor: 101 }],
    [{ voucherShippingMinor: -1 }],
    [{ voucherForfeitedMinor: -1 }],
  ])("refuză %j", async (data) => {
    await rejects((tx) => returnWith(tx, data), /return_request_voucher_check/);
  });

  it("refuză o parte negativă pe linia de retur", async () => {
    await rejects((tx) => returnWith(tx, {}, -1), /return_item_voucher_check/);
  });
});

// -------------------------------------------------------------------------------------------------- voucher și registru

describe("voucherul", () => {
  it("se naște activ, cu soldul 0, și primește soldul din rândul de emitere", async () => {
    await accepts(async (tx) => {
      const voucher = await tx.voucher.create({ data: voucherData() });
      expect(voucher).toMatchObject({ balanceMinor: 0, status: "active", isTransferable: true });
      await entry(tx, voucher.id, "issue", 20_000);
      expect(await stateOf(tx, voucher.id)).toEqual({ balanceMinor: 20_000, status: "active" });
    });
  });

  it.each([
    ["cu sold la creare", { balanceMinor: 100 }, /voucher_balance/],
    ["cu alt status la creare", { status: "used" }, /voucher_balance/],
    ["cu valoare 0", { initialValueMinor: 0 }, /voucher_value_check/],
    ["cu cod prea scurt", { code: "ABC" }, /voucher_code_check/],
    ["cu cod cu liniuțe (nenormalizat)", { code: "ABCD-EFGH-JKLM-NPQR" }, /voucher_code_check/],
    ["cu mesaj de 501 caractere", { message: "a".repeat(501) }, /voucher_message_check/],
    [
      "cu comanda de cumpărare fără linie (una setată, una nulă)",
      { purchasedOrderId: "o_1" },
      /voucher_purchase_check/,
    ],
    [
      "cu linia fără comandă (una setată, una nulă)",
      { purchasedOrderLineId: "l_1" },
      /voucher_purchase_check/,
    ],
  ] as const)("refuză un voucher %s", async (_name, data, pattern) => {
    await rejects(async (tx) => {
      await tx.voucher.create({ data: voucherData(data) });
    }, pattern);
  });

  it("codul e unic și o linie de comandă aduce cel mult un voucher", async () => {
    await rejects(async (tx) => {
      const same = code();
      await tx.voucher.create({ data: voucherData({ code: same }) });
      await tx.voucher.create({ data: voucherData({ code: same }) });
    });
    await rejects(async (tx) => {
      const link = { purchasedOrderId: "o_1", purchasedOrderLineId: `l_${uid()}` };
      await tx.voucher.create({ data: voucherData(link) });
      await tx.voucher.create({ data: voucherData(link) });
    });
  });

  it.each([
    ["soldul", { balanceMinor: 100 }],
    ["statusul", { status: "cancelled" }],
    ["codul", { code: "ZZZZZZZZZZZZZZZZZZZZ" }],
    ["valoarea inițială", { initialValueMinor: 90_000 }],
    ["data de expirare", { expiresAt: inDays(900) }],
    ["comanda de cumpărare", { purchasedOrderId: "o_9", purchasedOrderLineId: "l_9" }],
  ])("%s nu se editează direct", async (_name, data) => {
    await rejects(async (tx) => {
      const id = await issued(tx);
      await tx.voucher.update({ where: { id }, data });
    }, /voucher_frozen|voucher_balance/);
  });

  it("soldul nu se editează nici prin SQL direct", async () => {
    await rejects(async (tx) => {
      const id = await issued(tx);
      await tx.$executeRaw`UPDATE voucher SET "balanceMinor" = "balanceMinor" + 1 WHERE id = ${id}`;
    }, /voucher_balance/);
  });

  it("destinatarul și mesajul se pot anonimiza, iar avertizarea se poate marca", async () => {
    await accepts(async (tx) => {
      const id = await issued(tx, 20_000, { issuedToEmail: "d@exemplu.test", message: "salut" });
      await tx.voucher.update({
        where: { id },
        data: { issuedToEmail: null, message: null, warnedAt: new Date() },
      });
    });
  });

  it("data de expirare se mută doar cu permisiunea explicită a scriptului de dezvoltare", async () => {
    await accepts(async (tx) => {
      const id = await issued(tx);
      await tx.$executeRawUnsafe("SET LOCAL ecom.dev_voucher_dates = 'on'");
      await tx.voucher.update({ where: { id }, data: { expiresAt: inDays(-1) } });
    });
    await rejects(async (tx) => {
      const id = await issued(tx);
      await tx.$executeRawUnsafe("SET LOCAL ecom.dev_voucher_dates = 'on'");
      // permisiunea privește DOAR datele, nu soldul
      await tx.voucher.update({ where: { id }, data: { balanceMinor: 0 } });
    }, /voucher_balance/);
  });
});

describe("registrul voucherului", () => {
  it("fiecare rând mișcă soldul și statusul, iar soldul de după îl calculează baza", async () => {
    await accepts(async (tx) => {
      const id = await issued(tx);
      const redeem = await entry(tx, id, "redeem", -20_000, { balanceAfterMinor: 999 });
      expect(redeem.balanceAfterMinor).toBe(0);
      expect(await stateOf(tx, id)).toEqual({ balanceMinor: 0, status: "used" });
      await entry(tx, id, "release", 20_000);
      expect(await stateOf(tx, id)).toEqual({ balanceMinor: 20_000, status: "active" });
      await entry(tx, id, "redeem", -5_000);
      await entry(tx, id, "refund", 2_000);
      await entry(tx, id, "adjust", -7_000);
      expect(await stateOf(tx, id)).toEqual({ balanceMinor: 10_000, status: "active" });
      await entry(tx, id, "expire", -10_000);
      expect(await stateOf(tx, id)).toEqual({ balanceMinor: 0, status: "expired" });
    });
    await accepts(async (tx) => {
      const id = await issued(tx);
      await entry(tx, id, "cancel", -20_000);
      expect(await stateOf(tx, id)).toEqual({ balanceMinor: 0, status: "cancelled" });
    });
    // anularea unui voucher folosit integral: 0 bani, dar nu mai poate primi nimic înapoi
    await accepts(async (tx) => {
      const id = await issued(tx);
      await entry(tx, id, "redeem", -20_000);
      await entry(tx, id, "cancel", 0);
      expect(await stateOf(tx, id)).toEqual({ balanceMinor: 0, status: "cancelled" });
    });
  });

  it.each([
    ["sub zero", [["redeem", -20_001]], /voucher_ledger_balance/],
    [
      "peste valoarea inițială",
      [
        ["redeem", -100],
        ["refund", 101],
      ],
      /voucher_ledger_balance/,
    ],
    ["o a doua emitere", [["issue", 20_000]], /voucher_ledger_issue|voucher_transaction_issue_uq/],
    [
      "folosirea unui voucher anulat",
      [
        ["cancel", -20_000],
        ["redeem", -1],
      ],
      /voucher_ledger_(state|balance)/,
    ],
    [
      "restituirea pe un voucher anulat",
      [
        ["cancel", -20_000],
        ["refund", 1],
      ],
      /voucher_ledger_state/,
    ],
    [
      "eliberarea pe un voucher anulat",
      [
        ["redeem", -100],
        ["cancel", -19_900],
        ["release", 100],
      ],
      /voucher_ledger_state/,
    ],
    [
      "folosirea unui voucher expirat de job",
      [
        ["expire", -20_000],
        ["redeem", -1],
      ],
      /voucher_ledger_(state|balance)/,
    ],
  ] as const)("refuză: %s", async (_name, rows, pattern) => {
    await rejects(async (tx) => {
      const id = await issued(tx);
      for (const [type, amount] of rows) await entry(tx, id, type, amount);
    }, pattern);
  });

  it("refuză folosirea unui voucher cu data de expirare trecută, chiar dacă jobul nu a rulat", async () => {
    await rejects(async (tx) => {
      const id = await issued(tx, 20_000, { expiresAt: inDays(-1) });
      await entry(tx, id, "redeem", -1);
    }, /voucher_ledger_expired/);
  });

  it("prima mișcare e emiterea, cu exact valoarea inițială", async () => {
    await rejects(async (tx) => {
      const voucher = await tx.voucher.create({ data: voucherData() });
      await entry(tx, voucher.id, "issue", 19_999);
    }, /voucher_ledger_issue/);
    await rejects(async (tx) => {
      const voucher = await tx.voucher.create({ data: voucherData() });
      await entry(tx, voucher.id, "refund", 100);
    }, /voucher_ledger_issue/);
  });

  it.each([
    ["issue", -20_000],
    ["redeem", 100],
    ["release", -100],
    ["refund", -100],
    ["adjust", 100],
    ["adjust", 0],
    ["expire", 100],
    ["cancel", 100],
    ["redeem", 0],
    ["altceva", -1],
  ])("semnul: %s cu %i e refuzat", async (type, amount) => {
    await rejects(async (tx) => {
      const id = await issued(tx);
      await entry(tx, id, "redeem", -500);
      await entry(tx, id, type, amount);
    }, /voucher_transaction_(type|sign|order)_check|voucher_ledger/);
  });

  it.each([
    ["redeem fără comandă", "redeem", -100, { orderId: null }],
    ["release fără comandă", "release", 100, { orderId: null }],
    ["refund fără comandă", "refund", 100, { orderId: null }],
    ["adjust cu comandă", "adjust", -100, { orderId: "o_1" }],
    ["expire cu comandă", "expire", -100, { orderId: "o_1" }],
  ] as const)("comanda: %s e refuzat", async (_name, type, amount, extra) => {
    await rejects(async (tx) => {
      const id = await issued(tx);
      await entry(tx, id, "redeem", -500);
      await entry(tx, id, type, amount, extra);
    }, /voucher_transaction_order_check/);
  });

  it.each([
    ["ajustare fără motiv (una setată, una nulă)", "adjust", { reason: null }],
    ["ajustare fără actor (una setată, una nulă)", "adjust", { actorId: null }],
    ["ajustare cu motiv gol", "adjust", { reason: "  " }],
    ["anulare fără motiv", "cancel", { reason: null }],
    ["anulare fără actor", "cancel", { actorId: null }],
    ["folosire cu actor", "redeem", { actorId: "u_admin" }],
  ] as const)("administrare: %s e refuzată", async (_name, type, extra) => {
    await rejects(async (tx) => {
      const id = await issued(tx);
      await entry(tx, id, type, -100, extra);
    }, /voucher_transaction_admin_check/);
  });

  it("cheia de idempotență e unică", async () => {
    await rejects(async (tx) => {
      const id = await issued(tx);
      await entry(tx, id, "redeem", -100, { key: "k-1" });
      await entry(tx, id, "redeem", -100, { key: "k-1" });
    });
  });

  it.each([
    [
      "modificat",
      (tx: TestTx, id: string) =>
        tx.voucherTransaction.update({ where: { id }, data: { amountMinor: -1 } }),
    ],
    ["șters", (tx: TestTx, id: string) => tx.voucherTransaction.delete({ where: { id } })],
    [
      "modificat prin SQL",
      (tx: TestTx, id: string) =>
        tx.$executeRaw`UPDATE voucher_transaction SET reason = 'x' WHERE id = ${id}`,
    ],
    [
      "șters prin SQL",
      (tx: TestTx, id: string) => tx.$executeRaw`DELETE FROM voucher_transaction WHERE id = ${id}`,
    ],
  ])("un rând de registru nu poate fi %s", async (_name, act) => {
    await rejects(async (tx) => {
      const voucherId = await issued(tx);
      const row = await entry(tx, voucherId, "redeem", -100);
      await act(tx, row.id);
    }, /voucher_ledger_immutable/);
  });
});

// ------------------------------------------------------------------------------------------------- comenzi salvate definitiv

describe("comenzi salvate DEFINITIV (verificările amânate rulează la COMMIT)", () => {
  it("o comandă acoperită integral și una parțial trec; una cu părți greșite e refuzată la COMMIT", async () => {
    const voucherId = await db.$transaction((tx) => issued(tx as unknown as TestTx, 50_000));
    committed.vouchers.push(voucherId);
    for (const shape of [
      {
        method: "voucher" as const,
        voucherId,
        amount: 32_000,
        shippingShare: 2_000,
        lines: [{ total: 30_000, share: 30_000 }],
      },
      {
        method: "card" as const,
        voucherId,
        amount: 10_001,
        shippingShare: 625,
        lines: [{ total: 30_000, share: 9_376 }],
      },
    ]) {
      const written = await db.$transaction((tx) => writeOrder(tx as unknown as TestTx, shape));
      committed.orders.push(written.orderId);
      committed.channels.push(written.channelId);
      // o schimbare de stare re-verifică, tot la COMMIT
      await db.order.update({ where: { id: written.orderId }, data: { adminNote: "verificat" } });
    }
    await expect(
      db.$transaction((tx) =>
        writeOrder(tx as unknown as TestTx, {
          method: "card",
          voucherId,
          amount: 10_000,
          shippingShare: 0,
          lines: [{ total: 30_000, share: 9_999 }],
        }),
      ),
    ).rejects.toThrow(/voucher_totals_integrity/);
  });

  it("factura cu linii de voucher pe produs și transport trece, salvată definitiv", async () => {
    const voucherId = await db.$transaction((tx) => issued(tx as unknown as TestTx, 50_000));
    committed.vouchers.push(voucherId);
    const written = await db.$transaction((tx) =>
      writeOrder(tx as unknown as TestTx, {
        method: "voucher",
        voucherId,
        amount: 32_000,
        shippingShare: 2_000,
        lines: [{ total: 30_000, share: 30_000 }],
      }),
    );
    committed.orders.push(written.orderId);
    committed.channels.push(written.channelId);
    // factură de 0,00 lei: produs + transport − voucher pe fiecare rând
    const lines = [
      { kind: "product", sku: "S", orderLineId: written.lineIds[0], gross: 30_000 },
      { kind: "voucher", sku: null, orderLineId: written.lineIds[0], gross: 30_000 },
      { kind: "shipping", sku: null, orderLineId: null, gross: 2_000 },
      { kind: "voucher", sku: null, orderLineId: null, gross: 2_000 },
    ];
    // factura nu e emisă (în coadă): se poate șterge odată cu comanda de probă
    await db.invoice.create({
      data: {
        orderId: written.orderId,
        kind: "invoice",
        docKey: "invoice",
        totalMinor: 0,
        taxMinor: 0,
        lines: {
          create: lines.map((l, index) => ({
            position: index + 1,
            kind: l.kind,
            sku: l.sku,
            orderLineId: l.orderLineId,
            title: "x",
            unitName: "buc",
            quantityTicks: 10_000n,
            unitPriceMinor: l.gross,
            lineTotalMinor: l.gross,
            netMinor: l.gross - vat(l.gross),
            taxMinor: vat(l.gross),
            taxRateBps: RATE,
          })),
        },
      },
    });
    await db.invoice.deleteMany({ where: { orderId: written.orderId } });
  });
});
