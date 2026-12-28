import { pickupActionFor } from "./order-pickup";
import { DIGITAL_CODE } from "./order-stages";

/**
 * Ce acțiuni se pot face pe o comandă, într-un singur loc: pagina comenzii, fișele de pe tablă și panoul de pe telefon. Condițiile
 * sunt cele de dinainte (pe stare și permisiune); serverul le reverifică oricum la fiecare acțiune. Interfața doar ascunde ce nu
 * se poate.
 */
export interface OrderActionFacts {
  status: string;
  paymentStatus: string;
  paymentMethod: string;
  fulfillmentStatus: string;
  /** `pickup`, `digital` sau tipul ofertei de livrare. */
  shippingKind: string;
}

export interface OrderActionCaps {
  /** `orders.write`: pregătire, furnizor, corectare, retrimitere. */
  write: boolean;
  /** `orders.cancel`. */
  cancel: boolean;
  /** `orders.refund`. */
  refund: boolean;
  /** `orders.mark_paid`. */
  markPaid: boolean;
  /** `orders.fulfill`: AWB și ridicare. */
  fulfill: boolean;
}

export interface OrderActionAvailability {
  process: boolean;
  markPaid: boolean;
  cancel: boolean;
  edit: boolean;
  supplier: boolean;
  /** AWB: pasul din secțiunea «Expediere» a comenzii. */
  ship: boolean;
  /** «Marchează ridicată» (și încasată): pasul din aceeași secțiune. */
  pickup: "pickup" | "pickup_and_collect" | null;
}

const OPEN = ["pending", "confirmed", "processing"];
const PREPARABLE = ["confirmed", "processing"];

export function orderActionAvailability(
  facts: OrderActionFacts,
  caps: OrderActionCaps,
): OrderActionAvailability {
  const open = OPEN.includes(facts.status);
  const preparable = PREPARABLE.includes(facts.status);
  const pickupKind = pickupActionFor(facts);
  const pickupAllowed =
    pickupKind === "pickup" ? caps.fulfill : pickupKind === "pickup_and_collect" && caps.markPaid;
  return {
    process: caps.write && facts.status === "confirmed",
    markPaid:
      caps.markPaid &&
      facts.paymentMethod === "bank_transfer" &&
      facts.status === "pending" &&
      facts.paymentStatus === "pending",
    cancel: caps.cancel && open && facts.fulfillmentStatus === "unfulfilled",
    edit: caps.write && open,
    supplier: caps.write && open,
    ship:
      caps.fulfill &&
      preparable &&
      facts.fulfillmentStatus === "unfulfilled" &&
      facts.shippingKind !== "pickup" &&
      facts.shippingKind !== DIGITAL_CODE,
    pickup: preparable && pickupAllowed ? pickupKind : null,
  };
}

export type NextOrderAction = "markPaid" | "process" | "pickup" | "ship";

/** Pasul următor de pe o fișă (un singur buton): încasarea, pregătirea, apoi ridicarea sau AWB-ul. */
export function nextOrderAction(state: OrderActionAvailability): NextOrderAction | null {
  if (state.markPaid) return "markPaid";
  if (state.process) return "process";
  if (state.pickup) return "pickup";
  return state.ship ? "ship" : null;
}
