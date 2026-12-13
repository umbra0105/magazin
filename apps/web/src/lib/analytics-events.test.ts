import { describe, expect, it } from "vitest";
import type { CartView, ListedProduct, ProductPageData } from "@ecom/core";
import { cartEventFor, listEventFor, productEventFor } from "./analytics-events";

/**
 * Faza 17d: evenimentele care se trimit din date pregătite pe server (pagina produsului, lista dintr-o categorie, coșul și
 * finalizarea). Valorile vin din datele paginii și din motorul de prețuri; niciun preț de grup, nicio valoare calculată aici.
 */
const variant = (over: Record<string, unknown> = {}) =>
  ({
    id: "v1",
    sku: "SKU-1",
    ean: "4006381333931",
    warrantyMonths: 24,
    label: "",
    optionValues: {},
    price: { amount: 19_900, compareAt: null },
    availability: {
      state: "in_stock",
      purchasable: true,
      leadTimeDays: null,
      remainingSteps: null,
    },
    sale: {
      basis: "unit",
      stepTicks: "10000",
      minSteps: null,
      stepLabel: null,
      unitSymbol: "buc",
      unitDecimals: 0,
    },
    isDefault: true,
    unitSymbol: "buc",
    manufacturerPartNumber: null,
    ...over,
  }) as unknown as ProductPageData["variants"][number];

const product = (variants = [variant()]): ProductPageData =>
  ({
    id: "p1",
    slug: "pompa",
    title: "Pompă",
    brand: { name: "Marca", slug: "marca" },
    trail: [
      { name: "Piscine", path: "piscine" },
      { name: "Pompe", path: "piscine/pompe" },
    ],
    variants,
  }) as unknown as ProductPageData;

describe("pagina produsului: view_item cu prețul public, și produsele cunoscute pentru coș", () => {
  it("articolul implicit: SKU, nume, marcă, categoria frunză, prețul afișat pe pagină", () => {
    const { event, known } = productEventFor(product(), "RON");
    expect(event).toEqual({
      name: "view_item",
      params: {
        currency: "RON",
        value: 199,
        items: [
          {
            item_id: "SKU-1",
            item_name: "Pompă",
            item_brand: "Marca",
            item_category: "Pompe",
            price: 199,
            quantity: 1,
          },
        ],
      },
    });
    expect(known).toEqual([
      { sku: "SKU-1", brand: "Marca", category: "Pompe", pieceUnitPriceMinor: 19_900 },
    ]);
  });

  it("prețul e cel de pe pagină: la promoție activă și afișată, prețul curent (nu cel tăiat)", () => {
    const { event } = productEventFor(
      product([variant({ price: { amount: 15_000, compareAt: 20_000 } })]),
      "RON",
    );
    expect(event?.params["value"]).toBe(150);
  });

  it("variante: se trimite varianta implicită cu eticheta ei; toate variantele sunt înregistrate cu prețul lor public", () => {
    const { event, known } = productEventFor(
      product([
        variant({
          id: "v1",
          sku: "A",
          label: "400 mm",
          isDefault: false,
          price: { amount: 10_000, compareAt: null },
        }),
        variant({
          id: "v2",
          sku: "B",
          label: "500 mm",
          isDefault: true,
          price: { amount: 12_000, compareAt: null },
        }),
      ]),
      "RON",
    );
    expect(
      (event?.params["items"] as unknown as { item_id: string; item_variant?: string }[])[0],
    ).toMatchObject({
      item_id: "B",
      item_variant: "500 mm",
    });
    expect(known.map((k) => [k.sku, k.pieceUnitPriceMinor])).toEqual([
      ["A", 10_000],
      ["B", 12_000],
    ]);
  });

  it("vândut pe unitate de măsură (ml, mp): fără preț pe bucată pentru coș, iar în eveniment valoarea afișată", () => {
    const sale = {
      basis: "unit",
      stepTicks: "25000",
      minSteps: null,
      stepLabel: null,
      unitSymbol: "ml",
      unitDecimals: 1,
    };
    const { event, known } = productEventFor(product([variant({ sale })]), "RON");
    expect(known[0]?.pieceUnitPriceMinor).toBeNull();
    expect(event?.params["value"]).toBe(199);
  });

  it("produs fără variante vandabile: niciun eveniment", () => {
    expect(productEventFor(product([]), "RON").event).toBeNull();
  });
});

describe("lista dintr-o categorie: view_item_list, cel mult 20 de articole", () => {
  const listed = (i: number, over: Record<string, unknown> = {}): ListedProduct =>
    ({
      id: `p${i}`,
      slug: `produs-${i}`,
      title: `Produs ${i}`,
      brandName: "Marca",
      price: { amount: 10_000 + i, compareAt: null, isRange: false },
      ...over,
    }) as unknown as ListedProduct;

  it("articolele cu SKU-ul variantei implicite; prețul din listă; primele 20", () => {
    const items = Array.from({ length: 30 }, (_v, i) => listed(i));
    const skus = new Map(items.map((p, i) => [p.id, `SKU-${i}`]));
    const event = listEventFor(items, skus, "Pompe", "Pompe", "RON");
    const out = event?.params["items"] as unknown as { item_id: string; price?: number }[];
    expect(out).toHaveLength(20);
    expect(out[0]).toMatchObject({ item_id: "SKU-0", price: 100 });
    expect(event?.params["item_list_name"]).toBe("Pompe");
    expect(event?.params).not.toHaveProperty("value");
  });

  it("un produs fără SKU cunoscut sau fără preț: SKU-ul lipsă îl scoate din listă, prețul lipsă îl lasă fără preț", () => {
    const items = [listed(1), listed(2, { price: null }), listed(3)];
    const skus = new Map([
      ["p1", "SKU-1"],
      ["p2", "SKU-2"],
    ]);
    const out = listEventFor(items, skus, "Lista", "Lista", "RON")?.params["items"] as unknown as {
      item_id: string;
      price?: number;
    }[];
    expect(out.map((i) => i.item_id)).toEqual(["SKU-1", "SKU-2"]);
    expect(out[1]).not.toHaveProperty("price");
  });

  it("lista goală: niciun eveniment", () => {
    expect(listEventFor([], new Map(), "L", "L", "RON")).toBeNull();
  });
});

describe("coșul și finalizarea: view_cart și begin_checkout din motorul de prețuri", () => {
  const cartLine = (over: Record<string, unknown> = {}) => ({
    variantId: "v1",
    productId: "p1",
    productSlug: "pompa",
    productTitle: "Pompă",
    variantLabel: null,
    sku: "SKU-1",
    quantityTicks: "20000",
    unit: { symbol: "buc", decimals: 0 },
    basis: "unit",
    included: true,
    pricing: { unitPriceMinor: 19_900, totalMinor: 39_800 },
    ...over,
  });
  const view = (over: Record<string, unknown> = {}): CartView =>
    ({
      lines: [cartLine()],
      totals: { totalMinor: 39_800, subtotalMinor: 39_800 },
      group: null,
      ...over,
    }) as unknown as CartView;

  it("view_cart și begin_checkout: articolele coșului și valoarea din motor", () => {
    for (const name of ["view_cart", "begin_checkout"] as const) {
      expect(cartEventFor(name, view(), "RON")).toEqual({
        name,
        params: {
          currency: "RON",
          value: 398,
          items: [{ item_id: "SKU-1", item_name: "Pompă", price: 199, quantity: 2 }],
        },
      });
    }
  });

  it("cu un grup cu preț special (Fidel, VIP, Partener): niciun eveniment, ca prețul de grup să nu iasă din magazin", () => {
    const grouped = view({ group: { name: "Partener 1", type: "cost_plus" } });
    expect(cartEventFor("view_cart", grouped, "RON")).toBeNull();
    expect(cartEventFor("begin_checkout", grouped, "RON")).toBeNull();
  });

  it("coș gol sau fără linii incluse: niciun eveniment; liniile excluse din total nu intră", () => {
    expect(cartEventFor("view_cart", view({ lines: [] }), "RON")).toBeNull();
    expect(
      cartEventFor("view_cart", view({ lines: [cartLine({ included: false })] }), "RON"),
    ).toBeNull();
    const mixed = view({ lines: [cartLine(), cartLine({ sku: "X", included: false })] });
    expect((cartEventFor("view_cart", mixed, "RON")?.params["items"] as unknown[]).length).toBe(1);
  });

  it("un cod de reducere pe coș nu intră în eveniment", () => {
    const withCoupon = view({
      coupon: { code: "BUNVENIT10", type: "percent", refusal: null, discountMinor: 100 },
    });
    const text = JSON.stringify(cartEventFor("begin_checkout", withCoupon, "RON"));
    expect(text).not.toMatch(/BUNVENIT10|coupon|cupon/i);
  });
});
