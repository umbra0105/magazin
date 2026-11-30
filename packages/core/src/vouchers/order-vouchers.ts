import type { Db } from "../db-tx";
import { RETURN_REFUND_KEY_PREFIX } from "../returns/return-constants";
import { VoucherError } from "./voucher-errors";
import {
  heldForOrder,
  redeemVoucher,
  releaseVoucherHold,
  restoreToVoucher,
} from "./voucher-ledger";
import { VOUCHER_WITHDRAWAL_KEY_PREFIX } from "./voucher-purchase-guards";

/**
 * Voucherul pe durata vieții comenzii (Faza 15c). Se apelează din `addOrderEvent`, în tranzacția evenimentului:
 *  - comandă NEPLĂTITĂ (plată eșuată sau nepornită, stoc pierdut, anulare): rezervarea de voucher se ELIBEREAZĂ;
 *  - comandă PLĂTITĂ anulată sau colet întors: ce n-a fost încă restituit se întoarce pe ACELAȘI voucher;
 *  - rambursarea unui retur confirmată: partea de voucher a returului revine pe voucher;
 *  - cardul rambursat INTEGRAL și cu cel puțin o rambursare de sumă liberă: voucherul se întoarce integral (clientul nu
 *    primește niciodată mai mult decât a plătit pe comandă). Rambursările parțiale merg doar pe card. Când cardul e întors
 *    doar prin retururi, voucherul revine proporțional, prin retur.
 * Totul e idempotent. ⚠️ Evenimentele scrise de aici au doar sume: niciodată codul voucherului.
 */

export interface VoucherOrderPorts {
  emit: (
    tx: Db,
    orderId: string,
    event: { type: string; message: string; data: Record<string, string | number> },
    now: Date,
  ) => Promise<void>;
}

/** Evenimente după care o comandă neplătită nu mai ține bani din voucher. */
const RELEASE_EVENTS: readonly string[] = [
  "payment.failed",
  "payment.initiation_failed",
  "payment.stock_lost",
  "payment.voucher_lost",
  "order.auto_cancelled",
];

export const VOUCHER_EVENT_TYPES: readonly string[] = [
  ...RELEASE_EVENTS,
  "order.cancelled",
  "order.returned_to_sender",
  "payment.refunded",
];

const PAID_STATES: ReadonlySet<string> = new Set(["paid", "partially_refunded", "refunded"]);

const RELEASED_MESSAGE = "Suma rezervată din voucher a fost eliberată";
const RESTORED_MESSAGE = "Valoarea plătită cu voucher a fost întoarsă pe voucher";
const FORFEITED_MESSAGE =
  "Valoarea plătită cu voucher nu a fost restituită: voucherul a expirat sau a fost anulat";

/** Eliberează rezervarea unei comenzi neplătite și o scrie în jurnalul comenzii. Întoarce suma eliberată. */
export async function releaseOrderVoucherHold(
  tx: Db,
  orderId: string,
  ports: VoucherOrderPorts,
  now: Date,
): Promise<number> {
  const amountMinor = await releaseVoucherHold(tx, { orderId, now });
  if (amountMinor === 0) return 0;
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { voucher: { select: { status: true } } },
  });
  // un voucher expirat între timp primește suma și o pierde în aceeași clipă: cazul trebuie să se vadă
  const expired = order.voucher?.status === "expired";
  await ports.emit(
    tx,
    orderId,
    {
      type: expired ? "voucher.forfeited" : "voucher.released",
      message: expired ? FORFEITED_MESSAGE : RELEASED_MESSAGE,
      data: { amountMinor },
    },
    now,
  );
  return amountMinor;
}

/** Întoarce pe voucher tot ce n-a fost încă restituit dintr-o comandă. */
async function restoreRemainder(
  tx: Db,
  orderId: string,
  source: "cancel" | "returned" | "card-refunded",
  amountMinor: number,
  ports: VoucherOrderPorts,
  now: Date,
): Promise<void> {
  // o singură mențiune de pierdere pentru «tot ce a rămas», din orice sursă ar veni a doua oară
  const told = await tx.orderEvent.findFirst({
    where: { orderId, type: "voucher.forfeited", data: { path: ["scope"], equals: "remainder" } },
    select: { id: true },
  });
  const sourceKey = `${source}:${orderId}`;
  const done = await tx.voucherTransaction.findUnique({
    where: { idempotencyKey: `refund:${sourceKey}` },
    select: { id: true },
  });
  if (done) return;
  const result = await restoreToVoucher(tx, { orderId, amountMinor, sourceKey, now });
  if (result.restoredMinor > 0) {
    await ports.emit(
      tx,
      orderId,
      {
        type: "voucher.restored",
        message: RESTORED_MESSAGE,
        data: { amountMinor: result.restoredMinor, scope: "remainder" },
      },
      now,
    );
  }
  if (result.forfeitedMinor > 0 && !told) {
    await ports.emit(
      tx,
      orderId,
      {
        type: "voucher.forfeited",
        message: FORFEITED_MESSAGE,
        data: { amountMinor: result.forfeitedMinor, scope: "remainder" },
      },
      now,
    );
  }
}

/**
 * `true` când plata care a confirmat comanda are cel puțin o rambursare de sumă liberă confirmată: în afara retururilor și a
 * retragerii unui voucher cumpărat.
 */
async function hasFreeCardRefund(tx: Db, orderId: string): Promise<boolean> {
  const primary = await tx.payment.findFirst({
    where: { orderId, status: { in: ["paid", "refunded"] } },
    orderBy: [{ capturedAt: "asc" }, { attemptNo: "asc" }],
    select: { id: true },
  });
  if (!primary) return false;
  const free = await tx.refund.count({
    where: {
      paymentId: primary.id,
      status: "confirmed",
      NOT: [
        { idempotencyKey: { startsWith: RETURN_REFUND_KEY_PREFIX } },
        { idempotencyKey: { startsWith: VOUCHER_WITHDRAWAL_KEY_PREFIX } },
      ],
    },
  });
  return free > 0;
}

/** Returul din spatele unei rambursări, după cheia ei; `null` pentru o rambursare de sumă liberă sau automată. */
export function returnIdOfRefundKey(idempotencyKey: string): string | null {
  if (!idempotencyKey.startsWith(RETURN_REFUND_KEY_PREFIX)) return null;
  return idempotencyKey.slice(RETURN_REFUND_KEY_PREFIX.length).split(":")[0] || null;
}

/**
 * `true` când «cardul rambursat integral» NU înseamnă «comanda rambursată integral»: comanda are voucher, cardul a fost golit
 * doar prin retururi, iar clientul păstrează produse sau transport (se întâmplă când pe card au rămas câțiva bani). Atunci
 * comanda rămâne «rambursată parțial»: factura nu se stornează toată, accesul nu se retrage și voucherul revine doar cât
 * spune returul. `currentReturnId` = returul care se încheie acum (încă neînchis).
 */
export async function voucherPortionKept(
  tx: Db,
  orderId: string,
  currentReturnId: string | null,
): Promise<boolean> {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: {
      voucherAmountMinor: true,
      shippingMinor: true,
      lines: { select: { id: true, quantity: true } },
    },
  });
  if (order.voucherAmountMinor === 0) return false;
  if (await hasFreeCardRefund(tx, orderId)) return false;
  const returns = await tx.returnRequest.findMany({
    where: {
      orderId,
      OR: [{ status: "refunded" }, ...(currentReturnId ? [{ id: currentReturnId }] : [])],
    },
    select: {
      refundShippingMinor: true,
      voucherShippingMinor: true,
      items: { select: { orderLineId: true, acceptedQty: true, refundLineMinor: true } },
    },
  });
  const shipping = returns.reduce(
    (sum, r) => sum + r.refundShippingMinor + r.voucherShippingMinor,
    0,
  );
  if (shipping < order.shippingMinor) return true;
  const back = new Map<string, bigint>();
  for (const item of returns.flatMap((r) => r.items)) {
    if (item.acceptedQty === null || item.refundLineMinor === null) continue;
    back.set(item.orderLineId, (back.get(item.orderLineId) ?? 0n) + item.acceptedQty);
  }
  return order.lines.some((line) => (back.get(line.id) ?? 0n) < line.quantity);
}

/**
 * Restituie pe voucher partea de voucher a unui retur încheiat (o singură dată) și scrie pe retur cât nu s-a putut restitui
 * (voucher expirat sau anulat).
 */
export async function restoreReturnVoucher(
  tx: Db,
  orderId: string,
  returnId: string,
  ports: VoucherOrderPorts,
  now: Date,
): Promise<void> {
  const ret = await tx.returnRequest.findUnique({
    where: { id: returnId },
    select: { orderId: true, status: true, voucherMinor: true },
  });
  if (!ret || ret.orderId !== orderId || ret.status !== "refunded" || ret.voucherMinor === 0) {
    return;
  }
  const sourceKey = `return:${returnId}`;
  const done = await tx.voucherTransaction.findUnique({
    where: { idempotencyKey: `refund:${sourceKey}` },
    select: { id: true },
  });
  const told = await tx.orderEvent.findFirst({
    where: { orderId, type: "voucher.forfeited", data: { path: ["returnId"], equals: returnId } },
    select: { id: true },
  });
  if (done || told) return;
  const result = await restoreToVoucher(tx, {
    orderId,
    amountMinor: ret.voucherMinor,
    sourceKey,
    now,
  });
  if (result.forfeitedMinor > 0) {
    await tx.returnRequest.update({
      where: { id: returnId },
      data: { voucherForfeitedMinor: result.forfeitedMinor },
    });
  }
  for (const [type, message, amountMinor] of [
    ["voucher.restored", RESTORED_MESSAGE, result.restoredMinor],
    ["voucher.forfeited", FORFEITED_MESSAGE, result.forfeitedMinor],
  ] as const) {
    if (amountMinor > 0) {
      await ports.emit(tx, orderId, { type, message, data: { amountMinor, returnId } }, now);
    }
  }
}

export async function scheduleOrderVouchers(
  tx: Db,
  orderId: string,
  event: { type: string; data?: unknown },
  ports: VoucherOrderPorts,
  now: Date,
): Promise<void> {
  if (!VOUCHER_EVENT_TYPES.includes(event.type)) return;
  // fără voucher pe comandă nu se întâmplă nimic; flag-ul și `taxMode` NU contează: banii deja reținuți se întorc oricum
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: { voucherId: true, voucherAmountMinor: true, paymentStatus: true },
  });
  if (!order?.voucherId || order.voucherAmountMinor === 0) return;
  const remainder = (source: "cancel" | "returned" | "card-refunded") =>
    restoreRemainder(tx, orderId, source, order.voucherAmountMinor, ports, now);

  if (RELEASE_EVENTS.includes(event.type)) {
    await releaseOrderVoucherHold(tx, orderId, ports, now);
  } else if (event.type === "order.cancelled") {
    if (PAID_STATES.has(order.paymentStatus)) await remainder("cancel");
    else await releaseOrderVoucherHold(tx, orderId, ports, now);
  } else if (event.type === "order.returned_to_sender") {
    await remainder("returned");
  } else {
    // rambursare confirmată: întâi partea returului (dacă e a unui retur), apoi, dacă e cazul, tot ce a mai rămas
    const returnId = await returnOfEvent(tx, event.data);
    if (returnId) await restoreReturnVoucher(tx, orderId, returnId, ports, now);
    if (order.paymentStatus === "refunded" && (await hasFreeCardRefund(tx, orderId))) {
      await remainder("card-refunded");
    }
  }
}

async function returnOfEvent(tx: Db, data: unknown): Promise<string | null> {
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const refundId = (data as Record<string, unknown>)["refundId"];
  if (typeof refundId !== "string") return null;
  const refund = await tx.refund.findUnique({
    where: { id: refundId },
    select: { status: true, idempotencyKey: true },
  });
  return refund?.status === "confirmed" ? returnIdOfRefundKey(refund.idempotencyKey) : null;
}

/**
 * Reia rezervarea de voucher a unei comenzi (reîncercarea plății, plată sosită după eliberare). `true` când comanda nu are
 * voucher, îl ține deja sau l-a luat acum; `false` când soldul nu mai ajunge (folosit, expirat sau anulat între timp).
 * Apelantul ține comanda blocată; stocul se blochează ÎNAINTEA voucherului, ca la plasare (fără blocaj reciproc).
 */
export async function retakeVoucherHold(tx: Db, orderId: string, now: Date): Promise<boolean> {
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { voucherId: true, voucherAmountMinor: true },
  });
  if (!order.voucherId || order.voucherAmountMinor === 0) return true;
  if ((await heldForOrder(tx, orderId)) > 0) return true;
  try {
    await redeemVoucher(tx, {
      voucherId: order.voucherId,
      orderId,
      amountMinor: order.voucherAmountMinor,
      now,
    });
  } catch (error) {
    if (error instanceof VoucherError && error.code === "VOUCHER_BALANCE_CHANGED") return false;
    throw error;
  }
  return true;
}
