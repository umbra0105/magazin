import type { Db } from "../db-tx";
import { releaseDiscountUsage } from "./discount-store";

/**
 * Eliberarea utilizării unui cupon (Faza 17a), în aceeași tranzacție cu evenimentul care o cauzează. Utilizarea se eliberează
 * când comanda ajunge «anulată» (anulare din cont sau din administrare, expirarea rezervării sau a ferestrei de plată cu
 * cardul, plată sosită fără stoc) ori când coletul se întoarce fără să fi fost plătit. Un retur după livrare nu eliberează.
 * O plată cu cardul eșuată nu e definitivă (clientul poate reîncerca): eliberarea vine odată cu anularea.
 */
export interface DiscountOrderPorts {
  emit: (
    tx: Db,
    orderId: string,
    event: { type: string; message: string },
    now: Date,
  ) => Promise<void>;
}

const PAID = new Set(["paid", "partially_refunded", "refunded", "chargeback"]);

export async function scheduleOrderDiscounts(
  tx: Db,
  orderId: string,
  event: { type: string },
  ports: DiscountOrderPorts,
  now: Date,
): Promise<void> {
  const order = await tx.order.findUnique({
    where: { id: orderId },
    select: { status: true, paymentStatus: true },
  });
  if (!order) return;
  const refusedParcel = event.type === "order.returned_to_sender" && !PAID.has(order.paymentStatus);
  if (order.status !== "cancelled" && !refusedParcel) return;
  if (!(await releaseDiscountUsage(tx, orderId, now))) return;
  await ports.emit(
    tx,
    orderId,
    { type: "discount.released", message: "Utilizarea codului de reducere a fost eliberată" },
    now,
  );
}
