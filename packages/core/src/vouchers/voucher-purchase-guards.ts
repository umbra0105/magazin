import type { Db } from "../db-tx";
import { VoucherError } from "./voucher-errors";
import { cancelVoucher, lockVoucher } from "./voucher-ledger";

/**
 * Banii unui voucher cadou cumpărat nu pot ieși de două ori (Faza 15c): cât voucherul e activ (sau urmează să fie creat),
 * clientul îl are, deci suma plătită pe el nu se rambursează liber, iar anularea comenzii de cumpărare îl anulează și pe el
 * (doar neatins). Modul separat, fără dependențe de comenzi sau plăți, ca rambursările și anularea să-l poată folosi.
 */

/** Cheia rambursării cerute de retragerea în 14 zile a unui voucher (nu e o rambursare «de sumă liberă»). */
export const VOUCHER_WITHDRAWAL_KEY_PREFIX = "voucher-withdrawal:";

const ORDER_CANCEL_REASON = "Comanda de cumpărare a fost anulată";
const ORDER_CANCEL_ACTOR = "system:order-cancel";

/** `true` când voucherul a fost folosit, restituit sau ajustat (o rezervare eliberată integral nu înseamnă folosire). */
export async function isVoucherTouched(db: Db, voucherId: string): Promise<boolean> {
  const changed = await db.voucherTransaction.count({
    where: { voucherId, type: { in: ["refund", "adjust"] } },
  });
  if (changed > 0) return true;
  const held = await db.voucherTransaction.aggregate({
    where: { voucherId, type: { in: ["redeem", "release"] } },
    _sum: { amountMinor: true },
  });
  return (held._sum.amountMinor ?? 0) !== 0;
}

/**
 * Cât din plata unei comenzi stă în vouchere cumpărate încă valabile: liniile de voucher fără voucher creat (comandă vie) sau
 * cu un voucher activ ori deja folosit.
 */
export async function liveGiftValueMinor(db: Db, orderId: string): Promise<number> {
  const order = await db.order.findUnique({
    where: { id: orderId },
    select: {
      status: true,
      lines: { where: { isGiftVoucher: true }, select: { id: true, lineTotalMinor: true } },
    },
  });
  if (!order || order.lines.length === 0) return 0;
  const vouchers = await db.voucher.findMany({
    where: { purchasedOrderLineId: { in: order.lines.map((line) => line.id) } },
    select: { purchasedOrderLineId: true, status: true },
  });
  const statusOf = new Map(vouchers.map((v) => [v.purchasedOrderLineId, v.status]));
  const dead = order.status === "cancelled" || order.status === "returned";
  return order.lines.reduce((sum, line) => {
    const status = statusOf.get(line.id);
    const live = status === undefined ? !dead : status === "active" || status === "used";
    return live ? sum + line.lineTotalMinor : sum;
  }, 0);
}

/**
 * La anularea comenzii de cumpărare: anulează voucherele ei neatinse. Unul folosit blochează anularea cu totul. Apelantul ține
 * comanda blocată și e în aceeași tranzacție cu anularea.
 */
export async function cancelPurchasedVouchers(tx: Db, orderId: string, now: Date): Promise<number> {
  const vouchers = await tx.voucher.findMany({
    where: { purchasedOrderId: orderId },
    orderBy: { id: "asc" },
    select: { id: true },
  });
  let cancelled = 0;
  for (const { id } of vouchers) {
    const locked = await lockVoucher(tx, id, now);
    if (!locked || locked.status === "cancelled") continue;
    if (await isVoucherTouched(tx, id)) {
      throw new VoucherError(
        "VOUCHER_PURCHASE_USED",
        "Comanda a cumpărat un voucher cadou care a fost deja folosit: nu se mai poate anula",
      );
    }
    await cancelVoucher(tx, {
      voucherId: id,
      reason: ORDER_CANCEL_REASON,
      actorId: ORDER_CANCEL_ACTOR,
      orderId,
      now,
    });
    cancelled += 1;
  }
  return cancelled;
}
