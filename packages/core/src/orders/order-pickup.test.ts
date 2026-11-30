import { describe, expect, it } from "vitest";
import { pickupActionFor } from "./order-pickup";
import { FULFILLMENT_STATUSES, ORDER_STATUSES, PAYMENT_STATUSES } from "./order-state";

/**
 * Ce buton de ridicare apare pe pagina comenzii. La ramburs CU ridicare personală există o singură acțiune («ridicată și
 * încasată»); la card și transfer rămâne «Marchează ridicată», cu aceeași regulă de afișare ca înainte.
 */
const ACTIVE = ["confirmed", "processing"];
const BEFORE_OR_PICKED = ["unfulfilled", "fulfilled", "in_transit", "delivered"];

describe("pickupActionFor", () => {
  it("fără ridicare personală nu există niciun buton, în nicio stare", () => {
    for (const kind of ["courier", "pallet", "digital", "easybox"]) {
      for (const paymentMethod of ["cod", "card", "bank_transfer"]) {
        expect(
          pickupActionFor({
            shippingKind: kind,
            paymentMethod,
            status: "confirmed",
            paymentStatus: "pending",
            fulfillmentStatus: "unfulfilled",
          }),
        ).toBeNull();
      }
    }
  });

  it("ramburs cu ridicare: «ridicată și încasată» doar cât plata e în așteptare și comanda e activă", () => {
    for (const status of ORDER_STATUSES) {
      for (const paymentStatus of PAYMENT_STATUSES) {
        for (const fulfillmentStatus of FULFILLMENT_STATUSES) {
          const action = pickupActionFor({
            shippingKind: "pickup",
            paymentMethod: "cod",
            status,
            paymentStatus,
            fulfillmentStatus,
          });
          const collect =
            ACTIVE.includes(status) &&
            paymentStatus === "pending" &&
            BEFORE_OR_PICKED.includes(fulfillmentStatus);
          const plain =
            ACTIVE.includes(status) &&
            paymentStatus !== "pending" &&
            fulfillmentStatus !== "delivered";
          expect(action, `${status}/${paymentStatus}/${fulfillmentStatus}`).toBe(
            collect ? "pickup_and_collect" : plain ? "pickup" : null,
          );
        }
      }
    }
  });

  it("card și transfer cu ridicare: exact regula veche (apare cât comanda nu e livrată)", () => {
    for (const paymentMethod of ["card", "bank_transfer"]) {
      for (const status of ORDER_STATUSES) {
        for (const paymentStatus of PAYMENT_STATUSES) {
          for (const fulfillmentStatus of FULFILLMENT_STATUSES) {
            expect(
              pickupActionFor({
                shippingKind: "pickup",
                paymentMethod,
                status,
                paymentStatus,
                fulfillmentStatus,
              }),
            ).toBe(fulfillmentStatus === "delivered" ? null : "pickup");
          }
        }
      }
    }
  });
});
