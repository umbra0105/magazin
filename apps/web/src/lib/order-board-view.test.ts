import { describe, expect, it } from "vitest";
import { boardPills, orderHeadline, type OrderLineFacts } from "./order-board-view";

const facts = (over: Partial<OrderLineFacts> = {}): OrderLineFacts => ({
  status: "confirmed",
  paymentStatus: "pending",
  fulfillmentStatus: "unfulfilled",
  paymentMethod: "cod",
  supplier: false,
  attention: false,
  needsRefund: false,
  installationStatus: null,
  ...over,
});
const keys = (list: { key: string }[]) => list.map((item) => item.key);

describe("pastila unui rând compact (una singură, cea care contează)", () => {
  it.each([
    [{ status: "cancelled" }, "status.cancelled"],
    [{ status: "returned" }, "status.returned"],
    [{ status: "cancelled", needsRefund: true }, "needsRefund"],
    [{ attention: true }, "attention"],
    [{ paymentStatus: "failed", status: "pending" }, "payment.failed"],
    [{ status: "pending" }, "payment.pending"],
    [{ supplier: true }, "supplier"],
    [{}, "fulfillment.unfulfilled"],
    [{ status: "processing", fulfillmentStatus: "in_transit" }, "fulfillment.in_transit"],
    // la furnizor nu ascunde că a plecat deja
    [{ supplier: true, fulfillmentStatus: "delivered" }, "fulfillment.delivered"],
  ])("%o → %s", (over, expected) => {
    expect(orderHeadline(facts(over)).key).toBe(expected);
  });

  it("tonul urmează starea", () => {
    expect(orderHeadline(facts({ attention: true })).tone).toBe("danger");
    expect(orderHeadline(facts({ status: "pending" })).tone).toBe("warning");
    expect(orderHeadline(facts({ fulfillmentStatus: "delivered" })).tone).toBe("success");
  });
});

describe("pastilele unei fișe de pe tablă", () => {
  it("în «Plată în așteptare» arată starea plății, în rest metoda", () => {
    expect(keys(boardPills(facts({ status: "pending" }), "payment"))).toEqual(["payment.pending"]);
    expect(keys(boardPills(facts(), "prepare"))).toEqual(["method.cod"]);
  });

  it("atenția, furnizorul, instalarea și plata eșuată rămân vizibile", () => {
    expect(
      keys(
        boardPills(
          facts({
            status: "pending",
            paymentStatus: "failed",
            attention: true,
            supplier: true,
            installationStatus: "requested",
          }),
          "payment",
        ),
      ),
    ).toEqual(["payment.failed", "attention", "supplier", "installation"]);
  });

  it("rambursarea de făcut înlocuiește «Necesită atenție»; expedierea parțială se vede", () => {
    expect(keys(boardPills(facts({ needsRefund: true, attention: true }), "prepare"))).toEqual([
      "method.cod",
      "needsRefund",
    ]);
    expect(keys(boardPills(facts({ fulfillmentStatus: "partially_fulfilled" }), "ready"))).toEqual([
      "method.cod",
      "fulfillment.partially_fulfilled",
    ]);
  });
});
