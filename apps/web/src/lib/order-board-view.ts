import type { OrderStage } from "@ecom/core";
import {
  FULFILLMENT_STATUS_TONE,
  ORDER_STATUS_TONE,
  PAYMENT_STATUS_TONE,
  type OrderTone,
} from "./order-tones";

/**
 * Ce pastile arată o comandă pe fișa de pe tablă și în rândul compact de pe telefon (mini-faza `admin-panou-comenzi`). Funcții
 * pure peste datele din listă: nu schimbă nicio stare, doar aleg ce se vede. Cheia e stabilă, textul vine din mesaje.
 */
export interface OrderLineFacts {
  status: string;
  paymentStatus: string;
  fulfillmentStatus: string;
  paymentMethod: string;
  supplier: boolean;
  attention: boolean;
  needsRefund: boolean;
  installationStatus: string | null;
}

export interface OrderPill {
  /** `status.x`, `payment.x`, `fulfillment.x`, `method.x`, `attention`, `needsRefund`, `supplier` sau `installation`. */
  key: string;
  tone: OrderTone;
}

const status = (value: string): OrderPill => ({
  key: `status.${value}`,
  tone: ORDER_STATUS_TONE[value] ?? "neutral",
});
const payment = (value: string): OrderPill => ({
  key: `payment.${value}`,
  tone: PAYMENT_STATUS_TONE[value] ?? "neutral",
});
const fulfillment = (value: string): OrderPill => ({
  key: `fulfillment.${value}`,
  tone: FULFILLMENT_STATUS_TONE[value] ?? "neutral",
});
const NEEDS_REFUND: OrderPill = { key: "needsRefund", tone: "danger" };
const ATTENTION: OrderPill = { key: "attention", tone: "danger" };
const SUPPLIER: OrderPill = { key: "supplier", tone: "info" };

/** Pastila unui rând de două linii: una singură, cea care cere cel mai mult să fie văzută. */
export function orderHeadline(order: OrderLineFacts): OrderPill {
  if (order.needsRefund) return NEEDS_REFUND;
  if (order.status === "cancelled" || order.status === "returned") return status(order.status);
  if (order.attention) return ATTENTION;
  if (order.paymentStatus === "failed") return payment("failed");
  if (order.status === "pending") return payment(order.paymentStatus);
  if (order.supplier && order.fulfillmentStatus === "unfulfilled") return SUPPLIER;
  return fulfillment(order.fulfillmentStatus);
}

/** Pastilele unei fișe: în prima coloană starea plății, în rest metoda, plus ce cere atenție. */
export function boardPills(order: OrderLineFacts, stage: OrderStage): OrderPill[] {
  const pills: OrderPill[] = [];
  if (stage === "payment") pills.push(payment(order.paymentStatus));
  else {
    pills.push({ key: `method.${order.paymentMethod}`, tone: "neutral" });
    if (order.paymentStatus === "failed") pills.push(payment("failed"));
  }
  if (order.needsRefund) pills.push(NEEDS_REFUND);
  else if (order.attention) pills.push(ATTENTION);
  if (order.supplier) pills.push(SUPPLIER);
  if (order.fulfillmentStatus === "partially_fulfilled") {
    pills.push(fulfillment("partially_fulfilled"));
  }
  if (order.installationStatus) pills.push({ key: "installation", tone: "neutral" });
  return pills;
}
