import { describe, expect, it } from "vitest";
import { billingSummary } from "./billing-summary";

const messages = { billingSame: "ca la livrare", billingSamePickup: "ca la ridicare" };
const values = {
  isCompany: false,
  companyName: "",
  vatId: "",
  billingSame: true,
  billing: { fullName: "Ion Popescu" },
};
const delivery = { digitalOnly: false, isPickup: false };

describe("rezumatul pasului «Facturare»", () => {
  it("la comanda doar digitală arată numele de pe factură: nu există pas de livrare", () => {
    // `billingSame` rămâne bifat implicit, deși alegerea nu se oferă fără livrare
    expect(billingSummary(values, { digitalOnly: true, isPickup: false }, messages)).toBe(
      "Ion Popescu",
    );
  });

  it("cu livrare, spune că datele sunt cele de la livrare sau de la ridicare", () => {
    expect(billingSummary(values, delivery, messages)).toBe("ca la livrare");
    expect(billingSummary(values, { digitalOnly: false, isPickup: true }, messages)).toBe(
      "ca la ridicare",
    );
  });

  it("arată numele separat sau firma, când sunt alese", () => {
    expect(billingSummary({ ...values, billingSame: false }, delivery, messages)).toBe(
      "Ion Popescu",
    );
    expect(
      billingSummary(
        { ...values, isCompany: true, companyName: "Firma SRL", vatId: "RO1" },
        { digitalOnly: true, isPickup: false },
        messages,
      ),
    ).toBe("Firma SRL · RO1");
  });
});
