import { inTx, type Db } from "../db-tx";
import { OrderError } from "./order-errors";
import { lockOrder, transitionOrder } from "./order-service";
import type { FulfillmentStatus } from "./order-state";

/**
 * «Marchează ridicată» pentru comenzile cu ridicare personală (Faza 14, decizia 2026-11-22): comanda nu are AWB, deci momentul
 * ridicării îl consemnează adminul. Acest moment pornește fereastra de retur (`resolveDeliveredAt`). Trece comanda prin tranzițiile
 * VALIDATE ale livrării (unfulfilled → fulfilled → in_transit → delivered), fiecare cu `OrderEvent`; pașii intermediari au tipul
 * `fulfillment.step` (fără email), iar ultimul `order.picked_up`. Idempotent: o comandă deja ridicată nu scrie al doilea eveniment.
 */
const PATH: readonly FulfillmentStatus[] = ["unfulfilled", "fulfilled", "in_transit", "delivered"];

const PICKUP_STATUSES: readonly string[] = ["confirmed", "processing"];

export interface PickupActionFacts {
  /** Tipul ofertei de livrare din instantaneul comenzii. */
  shippingKind: string;
  paymentMethod: string;
  status: string;
  paymentStatus: string;
  fulfillmentStatus: string;
}

/**
 * Ce buton de ridicare are pagina comenzii (secțiunea «Expediere»). La ramburs CU ridicare personală e o singură acțiune,
 * «Marchează ridicată și încasată», cât plata e în așteptare (și dacă ridicarea a fost deja consemnată fără încasare). La card
 * și transfer rămâne «Marchează ridicată», cât comanda nu e livrată. Permisiunea o aplică apelantul, iar serverul o reverifică.
 */
export function pickupActionFor(facts: PickupActionFacts): "pickup" | "pickup_and_collect" | null {
  if (facts.shippingKind !== "pickup") return null;
  const plain = facts.fulfillmentStatus === "delivered" ? null : "pickup";
  if (facts.paymentMethod !== "cod") return plain;
  if (!PICKUP_STATUSES.includes(facts.status)) return null;
  if (facts.paymentStatus !== "pending") return plain;
  return (PATH as readonly string[]).includes(facts.fulfillmentStatus)
    ? "pickup_and_collect"
    : null;
}

export async function markOrderPickedUp(
  db: Db,
  orderId: string,
  actorLabel: string,
  now: Date,
): Promise<void> {
  await inTx(db, (tx) => markOrderPickedUpInTx(tx, orderId, actorLabel, now));
}

/** Aceeași ridicare, într-o tranzacție deja deschisă de apelant («ridicată și încasată»). */
export async function markOrderPickedUpInTx(
  tx: Db,
  orderId: string,
  actorLabel: string,
  now: Date,
): Promise<void> {
  const states = await lockOrder(tx, orderId);
  if (!states) throw new OrderError("ORDER_NOT_FOUND", "Comanda nu există", { orderId });
  const order = await tx.order.findUniqueOrThrow({
    where: { id: orderId },
    select: { shippingSnapshot: true },
  });
  const snapshot = order.shippingSnapshot as { kind?: unknown } | null;
  if (snapshot?.kind !== "pickup") {
    throw new OrderError(
      "ORDER_PICKUP_INVALID",
      "Doar comenzile cu ridicare personală se marchează ca ridicate",
    );
  }
  if (!PICKUP_STATUSES.includes(states.status)) {
    throw new OrderError(
      "ORDER_PICKUP_INVALID",
      "Comanda trebuie să fie confirmată ca să poată fi marcată ca ridicată",
      { status: states.status },
    );
  }
  let at = PATH.indexOf(states.fulfillmentStatus);
  if (at < 0) {
    throw new OrderError(
      "ORDER_PICKUP_INVALID",
      "Starea de livrare a comenzii nu permite ridicarea",
      {
        fulfillmentStatus: states.fulfillmentStatus,
      },
    );
  }
  if (at === PATH.length - 1) return; // deja ridicată
  while (at < PATH.length - 1) {
    const next = PATH[at + 1] as FulfillmentStatus;
    await transitionOrder(
      tx,
      orderId,
      { fulfillmentStatus: next },
      next === "delivered"
        ? { type: "order.picked_up", message: "Comanda a fost ridicată", actorLabel }
        : {
            type: "fulfillment.step",
            message: `Pregătită pentru ridicare (${next})`,
            actorLabel,
          },
      now,
    );
    at += 1;
  }
}
