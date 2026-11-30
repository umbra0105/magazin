import { inTx, type Db } from "../db-tx";
import { VOUCHER_ORDER_PORTS, lockOrder } from "../orders/order-service";
import { releaseOrderVoucherHold } from "./order-vouchers";

/**
 * Rezervarea de voucher a unei comenzi cu cardul ține exact cât rezervarea de stoc (Faza 15c, decizia 8): când termenul trece
 * fără plată, banii din voucher se eliberează, chiar dacă comanda mai așteaptă o reîncercare. Reîncercarea (sau o plată sosită
 * târziu) îi ia din nou, doar dacă soldul mai ajunge. Merge și cu voucherele oprite: ce e reținut trebuie să se întoarcă.
 * Idempotent și sigur la mai multe instanțe (blocare + re-verificare).
 */
export async function releaseExpiredCardVoucherHolds(
  db: Db,
  options: { now: Date; limit?: number },
): Promise<{ released: number; failed: number; more: boolean }> {
  const limit = options.limit ?? 50;
  const at = options.now.toISOString();
  // doar comenzile care chiar mai țin bani: cele deja eliberate nu ocupă lotul
  const due = await db.$queryRaw<{ id: string }[]>`
    SELECT o.id FROM customer_order o
    WHERE o."paymentMethod" = 'card' AND o."status" = 'pending' AND o."paymentStatus" = 'pending'
      AND o."voucherAmountMinor" > 0
      AND o."reservationExpiresAt" <= ${at}::timestamptz AT TIME ZONE 'utc'
      AND (SELECT COALESCE(SUM(t."amountMinor"), 0) FROM voucher_transaction t
           WHERE t."orderId" = o.id AND t."type" IN ('redeem', 'release')) < 0
    ORDER BY o."reservationExpiresAt", o.id
    LIMIT ${limit + 1}`;
  let released = 0;
  let failed = 0;
  for (const { id } of due.slice(0, limit)) {
    try {
      const amount = await inTx(db, async (tx) => {
        const states = await lockOrder(tx, id);
        // re-verificare sub blocare: între timp a fost plătită, anulată sau reîncercată
        if (!states || states.status !== "pending" || states.paymentStatus !== "pending") return 0;
        const order = await tx.order.findUniqueOrThrow({
          where: { id },
          select: { reservationExpiresAt: true },
        });
        if (!order.reservationExpiresAt || order.reservationExpiresAt > options.now) return 0;
        return releaseOrderVoucherHold(tx, id, VOUCHER_ORDER_PORTS, options.now);
      });
      if (amount > 0) released += 1;
    } catch {
      failed += 1;
    }
  }
  return { released, failed, more: due.length > limit };
}
