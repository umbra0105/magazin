import { describe, expect, it } from "vitest";
import {
  nextOrderAction,
  orderActionAvailability,
  type OrderActionCaps,
  type OrderActionFacts,
} from "./order-availability";

/**
 * Acțiunile unei comenzi, într-un singur loc (pagina comenzii, fișele de pe tablă și panoul de pe telefon): aceleași condiții ca
 * până acum, pe stare și pe permisiune. Nicio acțiune într-o stare în care serverul o refuză.
 */
const ALL: OrderActionCaps = {
  write: true,
  cancel: true,
  refund: true,
  markPaid: true,
  fulfill: true,
};
const NONE: OrderActionCaps = {
  write: false,
  cancel: false,
  refund: false,
  markPaid: false,
  fulfill: false,
};

const order = (over: Partial<OrderActionFacts> = {}): OrderActionFacts => ({
  status: "confirmed",
  paymentStatus: "pending",
  paymentMethod: "cod",
  fulfillmentStatus: "unfulfilled",
  shippingKind: "courier",
  ...over,
});

describe("orderActionAvailability", () => {
  it("comandă confirmată, ramburs: pregătire, AWB, anulare, furnizor, corectare", () => {
    expect(orderActionAvailability(order(), ALL)).toEqual({
      process: true,
      markPaid: false,
      cancel: true,
      edit: true,
      supplier: true,
      ship: true,
      pickup: null,
    });
  });

  it("transfer bancar în așteptare: doar «Marchează plătit» ca pas următor", () => {
    const state = orderActionAvailability(
      order({ status: "pending", paymentMethod: "bank_transfer" }),
      ALL,
    );
    expect(state.markPaid).toBe(true);
    expect(state.process).toBe(false);
    expect(state.ship).toBe(false);
    expect(nextOrderAction(state)).toBe("markPaid");
  });

  it("card neplătit: nicio acțiune de pregătire sau de încasare", () => {
    const state = orderActionAvailability(order({ status: "pending", paymentMethod: "card" }), ALL);
    expect(state.markPaid).toBe(false);
    expect(state.process).toBe(false);
    expect(nextOrderAction(state)).toBeNull();
  });

  it("în procesare: pasul următor e AWB-ul; la ridicare personală, ridicarea", () => {
    expect(nextOrderAction(orderActionAvailability(order({ status: "processing" }), ALL))).toBe(
      "ship",
    );
    const pickup = orderActionAvailability(
      order({ status: "processing", shippingKind: "pickup" }),
      ALL,
    );
    expect(pickup.ship).toBe(false);
    expect(pickup.pickup).toBe("pickup_and_collect");
    expect(nextOrderAction(pickup)).toBe("pickup");
  });

  it("ridicarea cere comanda confirmată sau în procesare (serverul o refuză altfel)", () => {
    const state = orderActionAvailability(
      order({ status: "pending", paymentMethod: "bank_transfer", shippingKind: "pickup" }),
      ALL,
    );
    expect(state.pickup).toBeNull();
  });

  it("comanda digitală nu primește AWB", () => {
    expect(
      orderActionAvailability(order({ status: "processing", shippingKind: "digital" }), ALL).ship,
    ).toBe(false);
  });

  it("expediată: fără anulare, fără AWB, fără pregătire", () => {
    const state = orderActionAvailability(
      order({ status: "processing", fulfillmentStatus: "in_transit" }),
      ALL,
    );
    expect(state).toMatchObject({ process: false, cancel: false, ship: false, supplier: true });
    expect(nextOrderAction(state)).toBeNull();
  });

  it.each(["cancelled", "returned", "completed"])("%s: nicio acțiune de flux", (status) => {
    const state = orderActionAvailability(
      order({ status, fulfillmentStatus: status === "completed" ? "delivered" : status }),
      ALL,
    );
    expect(state).toMatchObject({
      process: false,
      markPaid: false,
      cancel: false,
      ship: false,
      supplier: false,
      edit: false,
      pickup: null,
    });
  });

  it("fără permisiuni: nicio acțiune, în nicio stare", () => {
    for (const status of ["pending", "confirmed", "processing"]) {
      for (const shippingKind of ["courier", "pickup"]) {
        const state = orderActionAvailability(
          order({ status, shippingKind, paymentMethod: "bank_transfer" }),
          NONE,
        );
        expect(Object.values(state).every((value) => value === false || value === null)).toBe(true);
      }
    }
  });

  it("permisiunile sunt separate: depozitul (doar expediere) vede AWB-ul, nu pregătirea sau anularea", () => {
    const state = orderActionAvailability(order(), { ...NONE, fulfill: true });
    expect(state).toMatchObject({ ship: true, process: false, cancel: false });
    expect(nextOrderAction(state)).toBe("ship");
  });

  it("ridicare cu ramburs fără dreptul de încasare: nicio ridicare", () => {
    const state = orderActionAvailability(order({ shippingKind: "pickup" }), {
      ...ALL,
      markPaid: false,
    });
    expect(state.pickup).toBeNull();
  });
});
