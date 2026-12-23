import { addQuantity, quantityFromTicks, vatFromGross } from "@ecom/shared";
import { discountShareForReturn } from "../pricing/points";
import { restoreReturnVoucher, voucherPortionKept } from "../vouchers/order-vouchers";
import { inTx, type Db } from "../db-tx";
import {
  buildPartialStorno,
  InvoiceDraftError,
  lineTotalFromUnit,
  type StornoRequestLine,
  type StornoReturned,
  type StornoSourceLine,
} from "../invoicing/invoice-draft";
import { selectedInvoiceProvider } from "../invoicing/invoice-schedule";
import { pointsReturnedBy, syncOrderLoyalty } from "../loyalty/order-loyalty";
import { LOYALTY_PORTS, VOUCHER_ORDER_PORTS, lockOrder } from "../orders/order-service";
import { requestOrderRefund, type OrderRefundDeps } from "../payments/order-refund";
import {
  RETURN_SHIPPING_REASON_MAX,
  returnRefundKey,
  RETURN_REFUND_KEY_PREFIX,
} from "./return-constants";
import { ReturnError } from "./return-errors";
import { closeReturnWithoutRefund } from "./return-settle";
import { lockReturn } from "./return-transition";

/**
 * Rambursarea unui retur (decizia 2026-11-22, D1). Suma propusă = DOAR produsele returnate: pentru fiecare linie acceptată, cu
 * ACELAȘI calcul ca stornoul parțial din Faza 13 (`buildPartialStorno`: o singură rotunjire pe linie, half-up, prin `Money` și
 * `Quantity`; ultima bucată dintr-o linie ia restul exact), deci rambursarea și stornoul au aceleași linii și aceleași sume. Transportul NU se adaugă singur: adminul îl poate adăuga manual, cu motiv.
 *
 * Returul NU are logică proprie de bani: rambursarea efectivă trece prin `requestOrderRefund` (serviciul din Faza 10: aceleași
 * permisiuni, aceeași limită pentru rolul Suport, aceeași idempotență, aceeași trimitere către procesator). Returul devine
 * «rambursat» abia când rambursarea e CONFIRMATĂ (`settleReturnOnRefund`, apelat din `addOrderEvent`).
 *
 * Voucher cadou (Faza 15c): banii sunt brutul minus partea de voucher a bucăților returnate (și, la transport, minus partea
 * lui de voucher), cu aceeași regulă cumulativă ca la puncte (ultima bucată ia restul, la ban). Partea de voucher revine pe
 * același voucher la confirmare, niciodată în bani.
 */

export interface RefundLineProposal {
  returnItemId: string;
  orderLineId: string;
  sku: string;
  title: string;
  acceptedTicks: bigint;
  /** BANII de rambursat pe linie: brutul bucăților returnate minus partea lor de reducere din puncte. */
  refundLineMinor: number;
  /** Partea de reducere din puncte a bucăților returnate (se întoarce ca puncte); 0 fără puncte. */
  loyaltyDiscountMinor: number;
  /** Partea de cupon a bucăților returnate (nu se întoarce: clientul nu a plătit-o); 0 fără cupon. */
  couponDiscountMinor: number;
  /** Partea bucăților returnate plătită cu voucher (revine pe voucher); 0 fără voucher. */
  voucherShareMinor: number;
}

export interface RefundProposal {
  lines: RefundLineProposal[];
  /** Banii de rambursat pe produse (= totalul stornoului parțial). */
  productsMinor: number;
  /** Reducerea din puncte a bucăților returnate. */
  loyaltyDiscountMinor: number;
  /** Partea de cupon a bucăților returnate. */
  couponDiscountMinor: number;
  /** Partea de voucher a bucăților returnate. */
  voucherMinor: number;
  /** Cererea de storno corespunzătoare (aceleași linii). */
  stornoRequest: StornoRequestLine[];
}

/** Construiește propunerea pentru un retur inspectat; nu scrie nimic. Refuză cantități care nu se pot factura sau depășesc comanda. */
export async function buildRefundProposal(tx: Db, returnId: string): Promise<RefundProposal> {
  const ret = await tx.returnRequest.findUnique({
    where: { id: returnId },
    select: {
      orderId: true,
      items: {
        where: { acceptedQty: { gt: 0n } },
        select: { id: true, orderLineId: true, acceptedQty: true },
        orderBy: { createdAt: "asc" },
      },
    },
  });
  if (!ret) throw new ReturnError("RETURN_NOT_FOUND", "Returul nu există");
  if (ret.items.length === 0) {
    throw new ReturnError(
      "RETURN_REFUND_INVALID",
      "Nicio bucată nu a fost acceptată la inspecție: nu există nimic de rambursat",
    );
  }
  const orderLines = await tx.orderLine.findMany({
    where: { orderId: ret.orderId },
    select: {
      id: true,
      sku: true,
      title: true,
      unitSymbol: true,
      quantity: true,
      unitPriceMinor: true,
      lineTotalMinor: true,
      taxMinor: true,
      taxRateBps: true,
      loyaltyDiscountMinor: true,
      couponDiscountMinor: true,
      voucherShareMinor: true,
    },
  });
  const source: StornoSourceLine[] = orderLines.map((l) => ({
    orderLineId: l.id,
    sku: l.sku,
    title: l.title,
    unitName: l.unitSymbol,
    quantityTicks: l.quantity,
    unitPriceMinor: l.unitPriceMinor,
    lineTotalMinor: l.lineTotalMinor,
    taxMinor: l.taxMinor,
    taxRateBps: l.taxRateBps,
    // un singur rând de reducere pe linie, ca pe factură: cuponul și punctele împreună
    ...(l.loyaltyDiscountMinor + l.couponDiscountMinor > 0
      ? { discountMinor: l.loyaltyDiscountMinor + l.couponDiscountMinor }
      : {}),
    ...(l.voucherShareMinor > 0 ? { voucherMinor: l.voucherShareMinor } : {}),
  }));
  // ce s-a rambursat deja din aceleași linii, prin ALTE retururi încheiate ale comenzii
  const earlier = await tx.returnItem.findMany({
    where: {
      return: { orderId: ret.orderId, status: "refunded", NOT: { id: returnId } },
      refundLineMinor: { not: null },
      acceptedQty: { gt: 0n },
    },
    select: {
      orderLineId: true,
      acceptedQty: true,
      refundLineMinor: true,
      loyaltyDiscountMinor: true,
      voucherShareMinor: true,
    },
  });
  const returned = new Map<string, StornoReturned>();
  for (const e of earlier) {
    const line = orderLines.find((l) => l.id === e.orderLineId);
    if (!line || e.acceptedQty === null || e.refundLineMinor === null) continue;
    const prev = returned.get(e.orderLineId) ?? {
      quantityTicks: 0n,
      lineTotalMinor: 0,
      taxMinor: 0,
    };
    // brutul deja returnat = banii rambursați + partea întoarsă ca puncte + partea întoarsă pe voucher. Cu cupon (care nu se
    // ține pe retur) brutul se deduce din cantitate: un retur mai vechi nu a luat ultima bucată, dacă mai urmează unul
    const gross =
      line.couponDiscountMinor > 0
        ? lineTotalFromUnit(line.unitPriceMinor, quantityFromTicks(e.acceptedQty))
        : e.refundLineMinor + e.loyaltyDiscountMinor + e.voucherShareMinor;
    returned.set(e.orderLineId, {
      quantityTicks: addQuantity(
        quantityFromTicks(prev.quantityTicks),
        quantityFromTicks(e.acceptedQty),
      ),
      lineTotalMinor: prev.lineTotalMinor + gross,
      taxMinor: prev.taxMinor + vatFromGross(gross, line.taxRateBps),
    });
  }
  const stornoRequest: StornoRequestLine[] = ret.items.map((i) => ({
    orderLineId: i.orderLineId,
    quantityTicks: quantityFromTicks(i.acceptedQty ?? 0n),
  }));
  let storno;
  try {
    storno = buildPartialStorno(source, returned, stornoRequest);
  } catch (error) {
    if (error instanceof InvoiceDraftError) {
      throw new ReturnError("RETURN_REFUND_INVALID", error.message, { code: error.code });
    }
    throw error;
  }
  const lines: RefundLineProposal[] = ret.items.map((item) => {
    const doc = storno.lines.find(
      (l) => l.kind === "product" && l.orderLineId === item.orderLineId,
    );
    if (!doc) throw new ReturnError("RETURN_REFUND_INVALID", "Linia nu apare în propunere");
    const deductionOf = (kind: string) =>
      storno.lines.find((l) => l.kind === kind && l.orderLineId === item.orderLineId)
        ?.lineTotalMinor ?? 0;
    const discount = deductionOf("discount");
    const voucher = deductionOf("voucher");
    // din reducerea bucăților, partea de puncte (care se întoarce ca puncte) se socotește ca fără cupon
    const line = orderLines.find((l) => l.id === item.orderLineId)!;
    const points =
      line.couponDiscountMinor > 0
        ? line.loyaltyDiscountMinor > 0
          ? discountShareForReturn({
              lineDiscountMinor: line.loyaltyDiscountMinor,
              lineGrossMinor: line.lineTotalMinor,
              grossBeforeMinor: returned.get(item.orderLineId)?.lineTotalMinor ?? 0,
              grossNowMinor: doc.lineTotalMinor,
            })
          : 0
        : discount;
    return {
      returnItemId: item.id,
      orderLineId: item.orderLineId,
      sku: doc.sku ?? "",
      title: doc.title,
      acceptedTicks: item.acceptedQty ?? 0n,
      refundLineMinor: doc.lineTotalMinor - discount - voucher,
      loyaltyDiscountMinor: points,
      couponDiscountMinor: discount - points,
      voucherShareMinor: voucher,
    };
  });
  return {
    lines,
    productsMinor: storno.totalMinor,
    loyaltyDiscountMinor: lines.reduce((sum, l) => sum + l.loyaltyDiscountMinor, 0),
    couponDiscountMinor: lines.reduce((sum, l) => sum + l.couponDiscountMinor, 0),
    voucherMinor: lines.reduce((sum, l) => sum + l.voucherShareMinor, 0),
    stornoRequest,
  };
}

export interface RefundReturnInput {
  returnId: string;
  actorLabel: string;
  /** `true` dacă actorul are `payments.refund` (fără limită de rambursare). */
  actorUnlimited: boolean;
  /** Transport rambursat manual, cu motiv (opțional). */
  shippingMinor?: number;
  shippingReason?: string;
}

export interface RefundReturnResult {
  /** Rambursarea de plată; `null` când returul s-a închis fără bani de rambursat (plătit integral cu puncte). */
  refundId: string | null;
  created: boolean;
  amountMinor: number;
  productsMinor: number;
  shippingMinor: number;
}

/** Cheia rambursării curente a unui retur: `return:<id>` la prima încercare, `return:<id>:N` după una eșuată. */
async function currentRefundKey(
  tx: Db,
  returnId: string,
): Promise<{ key: string; existing: boolean }> {
  const base = returnRefundKey(returnId);
  const prior = await tx.refund.findMany({
    where: { idempotencyKey: { startsWith: base } },
    orderBy: { createdAt: "asc" },
    select: { idempotencyKey: true, status: true },
  });
  const last = prior.at(-1);
  if (!last) return { key: base, existing: false };
  if (last.status === "failed") return { key: `${base}:${prior.length + 1}`, existing: false };
  return { key: last.idempotencyKey, existing: true };
}

export interface ReturnPointsPreview {
  /** Punctele care se întorc clientului la această rambursare. */
  points: number;
  /** Reducerea din puncte aferentă bucăților returnate, în bani. */
  discountMinor: number;
}

/**
 * Ce vede adminul ÎNAINTE de rambursarea unui retur inspectat: câte puncte se întorc. Nu scrie nimic și nu recalculează separat:
 * numărul vine din aceeași funcție ca întoarcerea efectivă (`pointsReturnedBy`), cu aceeași propunere de rambursare.
 * `shippingMinor` e transportul pe care adminul vrea să-l adauge; el contează doar dacă rambursarea ar completa suma plătită.
 * Cu o rambursare deja cerută, contează transportul ei. `null` = nimic de afișat.
 */
export async function previewReturnPoints(
  db: Db,
  returnId: string,
  shippingMinor = 0,
): Promise<ReturnPointsPreview | null> {
  const ret = await db.returnRequest.findUnique({
    where: { id: returnId },
    select: {
      status: true,
      orderId: true,
      refundShippingMinor: true,
      order: { select: { shippingMinor: true, loyaltyPointsUsed: true } },
    },
  });
  if (!ret || ret.status !== "inspected" || ret.order.loyaltyPointsUsed === 0) return null;
  let proposal: RefundProposal;
  try {
    proposal = await buildRefundProposal(db, returnId);
  } catch (error) {
    if (error instanceof ReturnError) return null;
    throw error;
  }
  const typed = Number.isSafeInteger(shippingMinor) && shippingMinor > 0 ? shippingMinor : 0;
  const { existing } = await currentRefundKey(db, returnId);
  const shipping = existing ? ret.refundShippingMinor : Math.min(typed, ret.order.shippingMinor);
  const amountMinor = proposal.productsMinor + shipping;
  // aceeași regulă ca la confirmare: plata devine «rambursată» când rambursările CONFIRMATE acoperă suma încasată
  const payment = await db.payment.findFirst({
    where: { orderId: ret.orderId, status: { in: ["paid", "refunded"] } },
    orderBy: [{ capturedAt: "asc" }, { attemptNo: "asc" }],
    select: { id: true, amountMinor: true },
  });
  let completesPayment = false;
  if (payment && amountMinor > 0) {
    const confirmed = await db.refund.aggregate({
      where: { paymentId: payment.id, status: "confirmed" },
      _sum: { amountMinor: true },
    });
    completesPayment = (confirmed._sum.amountMinor ?? 0) + amountMinor >= payment.amountMinor;
  }
  const points = await pointsReturnedBy(db, ret.orderId, {
    discountMinor: proposal.loyaltyDiscountMinor,
    completesPayment,
  });
  return points === null ? null : { points, discountMinor: proposal.loyaltyDiscountMinor };
}

/**
 * Partea de voucher a transportului rambursat într-un retur: proporțional cu ce s-a rambursat în total din transport, ultima
 * parte ia restul. La o comandă cu voucher, transportul rambursat prin toate retururile nu poate depăși transportul comenzii.
 */
async function voucherShippingOfReturn(
  tx: Db,
  orderId: string,
  order: { shippingMinor: number; voucherAmountMinor: number; voucherShippingMinor: number },
  shippingMinor: number,
): Promise<number> {
  if (order.voucherAmountMinor === 0 || shippingMinor === 0) return 0;
  const earlier = await tx.returnRequest.aggregate({
    where: { orderId, status: "refunded" },
    _sum: { refundShippingMinor: true, voucherShippingMinor: true },
  });
  const before = (earlier._sum.refundShippingMinor ?? 0) + (earlier._sum.voucherShippingMinor ?? 0);
  if (before + shippingMinor > order.shippingMinor) {
    throw new ReturnError(
      "RETURN_REFUND_INVALID",
      "Transportul rambursat în total nu poate depăși transportul comenzii",
    );
  }
  return discountShareForReturn({
    lineDiscountMinor: order.voucherShippingMinor,
    lineGrossMinor: order.shippingMinor,
    grossBeforeMinor: before,
    grossNowMinor: shippingMinor,
  });
}

export async function refundReturn(
  deps: OrderRefundDeps,
  input: RefundReturnInput,
): Promise<RefundReturnResult> {
  const shippingMinor = input.shippingMinor ?? 0;
  const shippingReason = (input.shippingReason ?? "").trim();
  if (!Number.isSafeInteger(shippingMinor) || shippingMinor < 0) {
    throw new ReturnError("RETURN_REFUND_INVALID", "Transportul rambursat nu poate fi negativ");
  }
  if (
    shippingMinor > 0 &&
    (shippingReason === "" || shippingReason.length > RETURN_SHIPPING_REASON_MAX)
  ) {
    throw new ReturnError(
      "RETURN_REFUND_INVALID",
      `Transportul rambursat cere un motiv (cel mult ${RETURN_SHIPPING_REASON_MAX} de caractere)`,
    );
  }
  const head = await deps.db.returnRequest.findUnique({
    where: { id: input.returnId },
    select: { orderId: true, number: true },
  });
  if (!head) throw new ReturnError("RETURN_NOT_FOUND", "Returul nu există");

  const prepared = await inTx(deps.db, async (tx) => {
    // ordinea blocărilor ca în serviciul de rambursări: comanda, apoi returul
    await lockOrder(tx, head.orderId);
    const locked = await lockReturn(tx, input.returnId);
    if (!locked) throw new ReturnError("RETURN_NOT_FOUND", "Returul nu există");
    if (locked.status === "refunded") {
      // dublu clic pe un retur închis fără rambursare: același rezultat, fără alte efecte
      const closed = await tx.returnRequest.findUniqueOrThrow({
        where: { id: input.returnId },
        select: { refundId: true, refundProductsMinor: true, refundShippingMinor: true },
      });
      if (closed.refundId === null) return null;
    }
    if (locked.status !== "inspected") {
      throw new ReturnError("RETURN_STATE_INVALID", "Rambursarea se face după inspecție", {
        status: locked.status,
      });
    }
    const { key, existing } = await currentRefundKey(tx, input.returnId);
    if (existing) {
      // cerere repetată (dublu-click): sumele rămân cele deja stabilite
      const row = await tx.returnRequest.findUniqueOrThrow({
        where: { id: input.returnId },
        select: { refundProductsMinor: true, refundShippingMinor: true },
      });
      const stored = await tx.refund.findUniqueOrThrow({
        where: { idempotencyKey: key },
        select: { amountMinor: true },
      });
      return {
        key,
        amountMinor: stored.amountMinor,
        productsMinor: row.refundProductsMinor ?? 0,
        shippingMinor: row.refundShippingMinor,
      };
    }
    // o singură rambursare de retur în așteptare pe comandă: stornourile se emit în ordine, ca sumele să rămână exacte
    const pending = await tx.refund.count({
      where: {
        orderId: head.orderId,
        idempotencyKey: { startsWith: RETURN_REFUND_KEY_PREFIX },
        status: { in: ["requested", "manual_required"] },
        NOT: { idempotencyKey: { startsWith: returnRefundKey(input.returnId) } },
      },
    });
    if (pending > 0) {
      throw new ReturnError(
        "RETURN_REFUND_PENDING_OTHER",
        "Comanda are o altă rambursare de retur în așteptare: încheie-o înainte",
      );
    }
    const proposal = await buildRefundProposal(tx, input.returnId);
    const order = await tx.order.findUniqueOrThrow({
      where: { id: head.orderId },
      select: { shippingMinor: true, voucherAmountMinor: true, voucherShippingMinor: true },
    });
    if (shippingMinor > order.shippingMinor) {
      throw new ReturnError(
        "RETURN_REFUND_INVALID",
        "Transportul rambursat nu poate depăși transportul plătit la comandă",
      );
    }
    // transportul introdus de admin e brut: partea plătită cu voucher revine pe voucher, restul în bani
    const voucherShippingMinor = await voucherShippingOfReturn(
      tx,
      head.orderId,
      order,
      shippingMinor,
    );
    const cashShippingMinor = shippingMinor - voucherShippingMinor;
    const voucherMinor = proposal.voucherMinor + voucherShippingMinor;
    const amountMinor = proposal.productsMinor + cashShippingMinor;
    // 0 lei de rambursat se acceptă DOAR când bucățile au fost plătite integral cu puncte (decizia 2026-11-26), cu voucher
    // cadou (Faza 15c) sau acoperite de cupon (Faza 17a)
    const noCash =
      amountMinor === 0 &&
      (proposal.loyaltyDiscountMinor > 0 || proposal.couponDiscountMinor > 0 || voucherMinor > 0);
    if (!Number.isSafeInteger(amountMinor) || (amountMinor <= 0 && !noCash)) {
      throw new ReturnError("RETURN_REFUND_INVALID", "Suma de rambursat trebuie să fie pozitivă");
    }
    // facturare activă: stornoul se poate emite doar peste o factură emisă (altfel nu există linii de verificat la ban)
    const provider = await selectedInvoiceProvider(tx);
    if (provider) {
      const invoice = await tx.invoice.findUnique({
        where: { orderId_docKey: { orderId: head.orderId, docKey: "invoice" } },
        select: { status: true },
      });
      if (!invoice || invoice.status !== "issued") {
        throw new ReturnError(
          "RETURN_REFUND_INVOICE_PENDING",
          "Factura comenzii nu e emisă: emite-o înainte de rambursare",
        );
      }
    }
    for (const line of proposal.lines) {
      await tx.returnItem.update({
        where: { id: line.returnItemId },
        data: {
          refundLineMinor: line.refundLineMinor,
          loyaltyDiscountMinor: line.loyaltyDiscountMinor,
          voucherShareMinor: line.voucherShareMinor,
        },
      });
    }
    await tx.returnRequest.update({
      where: { id: input.returnId },
      data: {
        refundProductsMinor: proposal.productsMinor,
        refundShippingMinor: cashShippingMinor,
        refundShippingReason: shippingMinor > 0 ? shippingReason : null,
        voucherMinor,
        voucherShippingMinor,
      },
    });
    if (provider && !noCash) {
      // rambursarea care ar completa suma plătită ar declanșa un storno TOTAL (Faza 13) peste stornourile parțiale deja emise;
      // la o comandă cu voucher din care clientul păstrează ceva, comanda nu devine rambursată integral, deci nu e cazul
      const payment = await tx.payment.findFirst({
        where: { orderId: head.orderId, status: { in: ["paid", "refunded"] } },
        orderBy: [{ capturedAt: "asc" }, { attemptNo: "asc" }],
        select: { amountMinor: true, refundCommittedMinor: true },
      });
      if (
        payment &&
        payment.refundCommittedMinor + amountMinor >= payment.amountMinor &&
        !(await voucherPortionKept(tx, head.orderId, input.returnId))
      ) {
        const partials = await tx.invoice.count({
          where: {
            orderId: head.orderId,
            kind: "storno",
            status: { not: "skipped" },
            // stornourile rambursărilor de bani nu se numără: restul le scade singur
            NOT: [
              { docKey: { in: ["storno:total", "storno:proforma"] } },
              { docKey: { startsWith: "storno:refund-" } },
            ],
          },
        });
        if (partials > 0) {
          throw new ReturnError(
            "RETURN_REFUND_COMPLETES_ORDER",
            "Rambursarea ar acoperi întreaga sumă plătită după stornouri parțiale: cazul cere o decizie contabilă",
          );
        }
      }
    }
    if (noCash) {
      const now = deps.now();
      await closeReturnWithoutRefund(tx, head.orderId, input.returnId, now);
      await restoreReturnVoucher(tx, head.orderId, input.returnId, VOUCHER_ORDER_PORTS, now);
      // punctele liniilor returnate se întorc, iar cele acordate peste banii rămași se revocă (fără eveniment de plată)
      await syncOrderLoyalty(tx, head.orderId, now, LOYALTY_PORTS);
      return null;
    }
    return {
      key,
      amountMinor,
      productsMinor: proposal.productsMinor,
      shippingMinor: cashShippingMinor,
    };
  });
  if (prepared === null) {
    return {
      refundId: null,
      created: false,
      amountMinor: 0,
      productsMinor: 0,
      shippingMinor: 0,
    };
  }

  const result = await requestOrderRefund(deps, {
    orderId: head.orderId,
    amountMinor: prepared.amountMinor,
    reason: `Retur R-${head.number}`,
    idempotencyKey: prepared.key,
    actorLabel: input.actorLabel,
    actorUnlimited: input.actorUnlimited,
  });
  return {
    refundId: result.refundId,
    created: result.created,
    amountMinor: prepared.amountMinor,
    productsMinor: prepared.productsMinor,
    shippingMinor: prepared.shippingMinor,
  };
}
