import { describe, expect, it } from "vitest";
import { FULFILLMENT_STATUSES, ORDER_STATUSES } from "./order-state";
import { ORDER_STAGES, orderStageOf, type OrderStageFacts } from "./order-stages";

/**
 * Etapele tablei de comenzi (mini-faza `admin-panou-comenzi`): o vedere peste stările de azi, fără stări noi. Fiecare comandă are
 * cel mult o etapă; cele anulate, returnate și ciornele nu au loc pe tablă (se văd în «Tabel»).
 */
const facts = (
  status: string,
  fulfillmentStatus: string,
  shippingMethodCode = "standard",
): OrderStageFacts => ({ status, fulfillmentStatus, shippingMethodCode });

describe("orderStageOf", () => {
  it.each([
    ["pending", "unfulfilled", "standard", "payment"],
    ["confirmed", "unfulfilled", "standard", "prepare"],
    ["confirmed", "unfulfilled", "pickup", "prepare"],
    ["processing", "unfulfilled", "standard", "ready"],
    ["confirmed", "fulfilled", "standard", "ready"],
    ["processing", "fulfilled", "pickup", "ready"],
    ["processing", "partially_fulfilled", "standard", "ready"],
    ["processing", "in_transit", "standard", "road"],
    ["confirmed", "delivered", "standard", "delivered"],
    ["completed", "delivered", "standard", "delivered"],
    // comanda 100% digitală: accesul acordat = livrată, nu «gata de trimis»
    ["confirmed", "fulfilled", "digital", "delivered"],
  ])("%s + %s (%s) → %s", (status, fulfillment, code, stage) => {
    expect(orderStageOf(facts(status, fulfillment, code))).toBe(stage);
  });

  it.each([
    ["cancelled", "cancelled"],
    ["cancelled", "unfulfilled"],
    ["returned", "returned"],
    ["draft", "unfulfilled"],
    ["processing", "returned"],
    ["completed", "unfulfilled"],
    ["pending", "cancelled"],
  ])("%s + %s nu are loc pe tablă", (status, fulfillment) => {
    expect(orderStageOf(facts(status, fulfillment))).toBeNull();
  });

  it("orice combinație de stări dă cel mult o etapă cunoscută", () => {
    for (const status of ORDER_STATUSES) {
      for (const fulfillment of FULFILLMENT_STATUSES) {
        for (const code of ["standard", "pickup", "digital"]) {
          const stage = orderStageOf(facts(status, fulfillment, code));
          if (stage !== null) expect(ORDER_STAGES).toContain(stage);
        }
      }
    }
  });
});
