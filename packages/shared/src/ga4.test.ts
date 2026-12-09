import { describe, expect, it } from "vitest";
import {
  GA4_LIST_MAX,
  ga4Event,
  ga4LineItem,
  minorToDecimal,
  type Ga4Item,
  type LineItemInput,
} from "./ga4";

/**
 * Structura evenimentelor GA4 (Faza 17d). Funcții pure: bani întregi → zecimale fără float, o listă ÎNCHISĂ de câmpuri (nimic
 * din ce nu e în tip nu poate ieși), cel mult 20 de articole pe listă.
 */
const line = (over: Partial<LineItemInput> = {}): LineItemInput => ({
  sku: "SKU-1",
  title: "Pompă",
  variantLabel: null,
  brand: "Marca",
  category: "Piscine > Pompe",
  basis: "unit",
  unitSymbol: "buc",
  unitDecimals: 0,
  quantityTicks: "30000",
  unitPriceMinor: 19_900,
  lineTotalMinor: 59_700,
  ...over,
});

describe("minorToDecimal: bani întregi → număr zecimal exact, fără float în calcul", () => {
  it.each([
    [19_900, 199],
    [19_990, 199.9],
    [5, 0.05],
    [100, 1],
    [123_456_789, 1_234_567.89],
  ])("%i", (minor, expected) => {
    expect(minorToDecimal(minor)).toBe(expected);
  });

  it("refuză valori negative sau zecimale", () => {
    expect(() => minorToDecimal(-1)).toThrow();
    expect(() => minorToDecimal(1.5)).toThrow();
    expect(() => minorToDecimal(Number.NaN)).toThrow();
  });
});

describe("ga4LineItem: preț × cantitate = valoarea liniei", () => {
  it("bucăți întregi: prețul pe bucată și numărul de bucăți", () => {
    expect(ga4LineItem(line())).toEqual({
      item_id: "SKU-1",
      item_name: "Pompă",
      item_brand: "Marca",
      item_category: "Piscine > Pompe",
      price: 199,
      quantity: 3,
    });
  });

  it("alte unități (ml, mp, kg) sau preț pe pas: valoarea liniei și cantitatea 1, ca produsul să nu iasă cu o valoare greșită", () => {
    const meters = ga4LineItem(
      line({
        unitSymbol: "ml",
        unitDecimals: 1,
        quantityTicks: "25000",
        unitPriceMinor: 1_000,
        lineTotalMinor: 2_500,
      }),
    );
    expect(meters).toMatchObject({ price: 25, quantity: 1 });
    const step = ga4LineItem(
      line({
        basis: "step",
        unitPriceMinor: 5_000,
        lineTotalMinor: 10_000,
        quantityTicks: "20000",
      }),
    );
    expect(step).toMatchObject({ price: 100, quantity: 1 });
  });

  it("varianta și marca apar doar când există; fără câmpuri goale", () => {
    const item = ga4LineItem(line({ brand: null, category: null, variantLabel: "12 kW · Alb" }));
    expect(item).toEqual({
      item_id: "SKU-1",
      item_name: "Pompă",
      item_variant: "12 kW · Alb",
      price: 199,
      quantity: 3,
    });
  });

  it("fără preț (necunoscut): articolul nu are câmpul `price`", () => {
    const item = ga4LineItem(line({ unitPriceMinor: null, lineTotalMinor: null }));
    expect(item).not.toHaveProperty("price");
    expect(item.quantity).toBe(3);
  });

  it("un câmp în plus pe intrare (email, telefon, cod de cupon) nu ajunge în articol", () => {
    const polluted = {
      ...line(),
      email: "client@exemplu.test",
      phone: "0712345678",
      couponCode: "BUNVENIT10",
      costPrice: 1234,
    } as unknown as LineItemInput;
    const text = JSON.stringify(ga4LineItem(polluted));
    for (const forbidden of ["client@", "0712345678", "BUNVENIT10", "1234", "email", "cost"]) {
      expect(text).not.toContain(forbidden);
    }
  });
});

describe("ga4Event: structura fiecărui eveniment", () => {
  const items: Ga4Item[] = [ga4LineItem(line())];

  it("view_item, add_to_cart, remove_from_cart, view_cart, begin_checkout: moneda, valoarea (când există) și articolele", () => {
    for (const name of [
      "view_item",
      "add_to_cart",
      "remove_from_cart",
      "view_cart",
      "begin_checkout",
    ] as const) {
      expect(ga4Event(name, { currency: "RON", valueMinor: 59_700, items })).toEqual({
        name,
        params: { currency: "RON", value: 597, items },
      });
    }
  });

  it("fără valoare (necunoscută): parametrul `value` lipsește, nu e 0", () => {
    const event = ga4Event("add_to_cart", { currency: "RON", items });
    expect(event.params).toEqual({ currency: "RON", items });
    expect(event.params).not.toHaveProperty("value");
  });

  it("view_item_list: numele listei și cel mult 20 de articole", () => {
    const many = Array.from({ length: 35 }, (_v, i) => ga4LineItem(line({ sku: `S-${i}` })));
    const event = ga4Event("view_item_list", { currency: "RON", items: many, listName: "Pompe" });
    expect(event.params["item_list_name"]).toBe("Pompe");
    expect((event.params["items"] as Ga4Item[]).length).toBe(GA4_LIST_MAX);
    expect(GA4_LIST_MAX).toBe(20);
    expect((event.params["items"] as Ga4Item[])[0]?.item_id).toBe("S-0");
  });

  it("purchase: transaction_id, valoarea, taxa, transportul, moneda și articolele", () => {
    const event = ga4Event("purchase", {
      currency: "RON",
      valueMinor: 69_700,
      items,
      purchase: { transactionId: "T-1042", taxMinor: 12_096, shippingMinor: 1_500 },
    });
    expect(event).toEqual({
      name: "purchase",
      params: {
        currency: "RON",
        value: 697,
        items,
        transaction_id: "T-1042",
        tax: 120.96,
        shipping: 15,
      },
    });
  });

  it("purchase fără datele tranzacției: refuză (nu există purchase fără transaction_id)", () => {
    expect(() => ga4Event("purchase", { currency: "RON", valueMinor: 1, items })).toThrow();
  });

  it("niciun parametru în afara listei: nici email, nici cod de cupon, nici identificator de client", () => {
    const polluted = {
      currency: "RON",
      valueMinor: 100,
      items,
      purchase: { transactionId: "T-1", taxMinor: 0, shippingMinor: 0 },
      email: "client@exemplu.test",
      coupon: "BUNVENIT10",
      user_id: "u-77",
    } as never;
    const text = JSON.stringify(ga4Event("purchase", polluted));
    for (const forbidden of ["client@", "BUNVENIT10", "u-77", "coupon", "user_id", "email"]) {
      expect(text).not.toContain(forbidden);
    }
  });

  it("moneda are trei litere mari (din setări); altceva e refuzat", () => {
    expect(() => ga4Event("view_item", { currency: "ron", items })).toThrow();
    expect(() => ga4Event("view_item", { currency: "", items })).toThrow();
  });
});
