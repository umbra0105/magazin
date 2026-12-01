import { randomUUID } from "node:crypto";
import type { CartOwner, CartRuntimeSettings } from "../cart/cart-service";
import type { CheckoutSettings } from "../orders/checkout-service";
import type { ShippingRuntimeSettings } from "../shipping/shipping-service";
import { NOW, q, type Harness } from "./checkout-fixtures";
import { createUser } from "./digital-fixtures";

/**
 * Cele 48 de coșuri ale testelor de paritate (Fazele 15, 15b și 15c), mutate din `group-parity.integration.test.ts` FĂRĂ nicio
 * schimbare de conținut (dovada: fixture-ul din 15b a rămas neatins, iar testul lui e verde). Un coș se schimbă doar adăugând
 * altul: fixture-urile înghețate depind de ele.
 */
export const DEMO_CARD = { code: "demo", mode: "demo" } as const;
export const COMPANY = { name: "FIRMA TEST SRL", vatId: "RO14399840" } as const;
export const THRESHOLD = 50_000;
export const DAY_MS = 86_400_000;

export type ProductOpts = NonNullable<Parameters<Harness["product"]>[0]>;
export type OfferWish = "cheapest" | "pickup" | "pallet" | "courier";
export type Variant = "guest" | "user" | "standard" | "fidel" | "vip" | "partner";
export const VARIANTS: readonly Variant[] = [
  "guest",
  "user",
  "standard",
  "fidel",
  "vip",
  "partner",
];
/** Grupurile de probă ale variantelor cu preț de grup (procentele din seed-ul magazinului). */
export const TEST_GROUPS = {
  fidel: { pricingType: "discount", discountBps: 500, earnsLoyaltyPoints: true },
  vip: { pricingType: "discount", discountBps: 700, earnsLoyaltyPoints: true },
  partner: { pricingType: "cost_plus", markupBps: 1200, earnsLoyaltyPoints: false },
} as const;

export interface ScenarioProduct {
  opts?: ProductOpts;
  quantity?: string;
  /** Preț promoțional; fereastra se calculează din ceasul injectat (`window`: activă implicit). */
  salePriceMinor?: number;
  window?: "active" | "expired" | "future";
  /** Preț de intrare NET, folosit DOAR de varianta `partner`; implicit 60% din prețul public. */
  costMinor?: number;
}

export interface Scenario {
  name: string;
  products: ScenarioProduct[];
  offer?: OfferWish;
  payment?: "cod" | "bank_transfer" | "card";
  company?: boolean;
  settings?: Partial<CheckoutSettings>;
  shipping?: Partial<ShippingRuntimeSettings>;
  cart?: Partial<CartRuntimeSettings>;
}

export const SCENARIOS: Scenario[] = [
  { name: "01 ramburs, curier, un produs", products: [{ opts: { price: 19_900 } }] },
  {
    name: "02 ramburs, curier, două produse cu cantități",
    products: [{ opts: { price: 19_900 } }, { opts: { price: 5_050 }, quantity: "3" }],
  },
  {
    name: "03 ramburs, curier, rotunjirea TVA pe linie (12345 × 7)",
    products: [{ opts: { price: 12_345 }, quantity: "7" }],
  },
  {
    name: "04 card, curier",
    products: [{ opts: { price: 19_900 } }],
    payment: "card",
    settings: { cardProvider: DEMO_CARD },
  },
  {
    name: "05 card, ridicare personală",
    products: [{ opts: { price: 19_900 } }],
    payment: "card",
    offer: "pickup",
    settings: { cardProvider: DEMO_CARD },
  },
  {
    name: "06 transfer bancar, curier (rezervare de 3 zile lucrătoare)",
    products: [{ opts: { price: 19_900 } }, { opts: { price: 7_777 }, quantity: "2" }],
    payment: "bank_transfer",
  },
  {
    name: "07 transfer bancar, ridicare personală",
    products: [{ opts: { price: 19_900 } }],
    payment: "bank_transfer",
    offer: "pickup",
  },
  {
    name: "08 ramburs, ridicare personală (fără taxă de ramburs)",
    products: [{ opts: { price: 19_900 } }],
    offer: "pickup",
  },
  {
    name: "09 ramburs, produs supradimensionat",
    products: [{ opts: { price: 89_900, shippingClass: "oversized", weightGrams: 45_000 } }],
  },
  {
    name: "10 ramburs, un produs pe palet",
    products: [{ opts: { price: 129_900, shippingClass: "pallet", weightGrams: 120_000 } }],
    offer: "pallet",
  },
  {
    name: "11 ramburs, palet împreună cu un produs standard",
    products: [
      { opts: { price: 129_900, shippingClass: "pallet", weightGrams: 120_000 } },
      { opts: { price: 4_900 }, quantity: "2" },
    ],
    offer: "pallet",
  },
  {
    name: "12 ramburs, curier, greutate mare (tarif pe kilogram în plus)",
    products: [{ opts: { price: 9_900, weightGrams: 18_000 }, quantity: "2" }],
  },
  {
    name: "13 prag de transport gratuit: cu 1 ban sub prag",
    products: [{ opts: { price: THRESHOLD - 1 } }],
    shipping: { freeShippingThresholdMinor: THRESHOLD },
  },
  {
    name: "14 prag de transport gratuit: exact la prag",
    products: [{ opts: { price: THRESHOLD } }],
    shipping: { freeShippingThresholdMinor: THRESHOLD },
  },
  {
    name: "15 prag de transport gratuit: cu 1 ban peste prag",
    products: [{ opts: { price: THRESHOLD + 1 } }],
    shipping: { freeShippingThresholdMinor: THRESHOLD },
  },
  {
    name: "16 prag de transport gratuit atins, cu taxă de ramburs",
    products: [{ opts: { price: 30_000 } }, { opts: { price: 20_000 } }],
    shipping: { freeShippingThresholdMinor: THRESHOLD },
  },
  {
    name: "17 prag atins, dar clasa supradimensionată nu e scutită",
    products: [{ opts: { price: 89_900, shippingClass: "oversized", weightGrams: 45_000 } }],
    shipping: { freeShippingThresholdMinor: THRESHOLD },
  },
  {
    name: "18 cantitate zecimală, pas de 0,3 (6,3 × 123,45)",
    products: [{ opts: { price: 12_345, step: "0,3" }, quantity: "6,3" }],
  },
  {
    name: "19 cantitate zecimală, pas de 0,05 (3,65 × 99,99)",
    products: [{ opts: { price: 9_999, step: "0,05" }, quantity: "3,65" }],
  },
  {
    name: "20 produs «La comandă» cu transfer bancar",
    products: [{ opts: { price: 25_000, physical: "0", allowBackorder: true } }],
    payment: "bank_transfer",
  },
  {
    name: "21 produs «La comandă» cu ramburs (refuzat)",
    products: [{ opts: { price: 25_000, physical: "0", allowBackorder: true } }],
    payment: "cod",
  },
  {
    name: "22 stoc limitat, ramburs",
    products: [{ opts: { price: 15_000, physical: "2" } }],
  },
  {
    name: "23 stoc negestionat, ramburs",
    products: [{ opts: { price: 15_000, manageStock: false, stockStatus: "instock" } }],
  },
  {
    name: "24 peste limita de ramburs pentru persoane fizice (refuzat)",
    products: [{ opts: { price: 1_100_000 } }],
  },
  {
    name: "25 persoană juridică, sub limita de ramburs pentru firme",
    products: [{ opts: { price: 450_000 } }],
    company: true,
  },
  {
    name: "26 persoană juridică, peste limita de ramburs pentru firme (refuzat)",
    products: [{ opts: { price: 520_000 } }],
    company: true,
  },
  {
    name: "27 promoție activă, afișată",
    products: [{ opts: { price: 19_900 }, salePriceMinor: 9_950 }],
    cart: { showSalePricing: true },
  },
  {
    name: "28 promoție activă, dar afișarea ei e oprită",
    products: [{ opts: { price: 19_900 }, salePriceMinor: 9_950 }],
    cart: { showSalePricing: false },
  },
  {
    name: "29 indicatorul pragului de transport din coș",
    products: [{ opts: { price: 80_000 } }],
    cart: { freeShippingThreshold: 100_000 },
  },
  {
    name: "30 promoție expirată (fereastra s-a încheiat ieri), afișarea pornită",
    products: [{ opts: { price: 19_900 }, salePriceMinor: 9_950, window: "expired" }],
    cart: { showSalePricing: true },
  },
  {
    name: "31 promoție viitoare (începe mâine), afișarea pornită",
    products: [{ opts: { price: 19_900 }, salePriceMinor: 9_950, window: "future" }],
    cart: { showSalePricing: true },
  },
  {
    name: "32 trei linii: promoție, cantitate zecimală și produs obișnuit, card",
    products: [
      { opts: { price: 33_333 }, salePriceMinor: 29_999, quantity: "3" },
      { opts: { price: 12_345, step: "0,3" }, quantity: "2,4" },
      { opts: { price: 4_999 } },
    ],
    payment: "card",
    settings: { cardProvider: DEMO_CARD },
    cart: { showSalePricing: true },
  },
  {
    name: "33 promoție care coboară sub pragul de transport gratuit, ramburs",
    products: [{ opts: { price: 60_000 }, salePriceMinor: 45_000 }],
    shipping: { freeShippingThresholdMinor: THRESHOLD },
    cart: { showSalePricing: true },
  },
  {
    name: "34 cinci linii cu fracțiuni de ban pe linie, transfer bancar",
    products: [
      { opts: { price: 3_333 }, quantity: "3" },
      { opts: { price: 1_111 }, quantity: "7" },
      { opts: { price: 9_999 }, quantity: "2" },
      { opts: { price: 2_501 }, quantity: "5" },
      { opts: { price: 77_777 } },
    ],
    payment: "bank_transfer",
  },
  {
    name: "35 palet cu promoție, transfer bancar",
    products: [
      {
        opts: { price: 129_900, shippingClass: "pallet", weightGrams: 120_000 },
        salePriceMinor: 99_900,
      },
    ],
    offer: "pallet",
    payment: "bank_transfer",
    cart: { showSalePricing: true },
  },
  {
    name: "36 coș 100% digital, card",
    products: [{ opts: { price: 30_000, type: "digital", manageStock: false } }],
    payment: "card",
    settings: { cardProvider: DEMO_CARD },
  },
  {
    name: "37 coș 100% digital, două produse, transfer bancar",
    products: [
      { opts: { price: 30_000, type: "digital", manageStock: false } },
      { opts: { price: 4_999, type: "digital", manageStock: false } },
    ],
    payment: "bank_transfer",
  },
  {
    name: "38 coș mixt, card",
    products: [
      { opts: { price: 19_900 } },
      { opts: { price: 30_000, type: "digital", manageStock: false } },
    ],
    payment: "card",
    settings: { cardProvider: DEMO_CARD },
  },
  {
    name: "39 coș mixt, ramburs",
    products: [
      { opts: { price: 19_900 }, quantity: "2" },
      { opts: { price: 12_345, type: "digital", manageStock: false } },
    ],
  },
  {
    name: "40 coș mixt: digitalul nu duce peste pragul de transport gratuit",
    products: [
      { opts: { price: 40_000 } },
      { opts: { price: 30_000, type: "digital", manageStock: false } },
    ],
    shipping: { freeShippingThresholdMinor: THRESHOLD },
  },
  {
    name: "41 promoție mai bună decât reducerea de grup, plus o linie fără promoție, ramburs",
    products: [
      { opts: { price: 10_000 }, salePriceMinor: 9_000, quantity: "3" },
      { opts: { price: 33_333 }, quantity: "2" },
    ],
    cart: { showSalePricing: true },
  },
  {
    name: "42 limita de ramburs pentru firme, trecută de grupul cost_plus",
    products: [{ opts: { price: 700_000 }, costMinor: 450_000 }],
  },
  {
    name: "43 ramburs aproape de limita persoanelor fizice (transportul o depășește la unii)",
    products: [{ opts: { price: 998_900 } }],
  },
  {
    name: "44 cantitate zecimală cu promoție, ridicare personală, card",
    products: [{ opts: { price: 12_345, step: "0,3" }, salePriceMinor: 11_999, quantity: "4,2" }],
    offer: "pickup",
    payment: "card",
    settings: { cardProvider: DEMO_CARD },
    cart: { showSalePricing: true },
  },
  {
    name: "45 ridicare personală, ramburs, cu prag de transport gratuit atins",
    products: [{ opts: { price: 60_000 } }],
    offer: "pickup",
    shipping: { freeShippingThresholdMinor: THRESHOLD },
  },
  {
    name: "46 prag de transport gratuit: peste prag la prețul public, sub prag după reducerea de grup",
    products: [{ opts: { price: 52_000 } }],
    shipping: { freeShippingThresholdMinor: THRESHOLD },
  },
  {
    name: "47 produs digital la promoție, card",
    products: [
      { opts: { price: 30_000, type: "digital", manageStock: false }, salePriceMinor: 19_999 },
    ],
    payment: "card",
    settings: { cardProvider: DEMO_CARD },
    cart: { showSalePricing: true },
  },
  {
    name: "48 coș mixt cu cantitate zecimală și palet, transfer bancar",
    products: [
      { opts: { price: 129_900, shippingClass: "pallet", weightGrams: 120_000 } },
      { opts: { price: 9_999, step: "0,05" }, quantity: "2,35" },
      { opts: { price: 7_501, type: "digital", manageStock: false } },
    ],
    offer: "pallet",
    payment: "bank_transfer",
  },
];

export function saleWindow(window: ScenarioProduct["window"]): { start: Date; end: Date } {
  if (window === "expired") {
    return { start: new Date(NOW.getTime() - 3 * DAY_MS), end: new Date(NOW.getTime() - DAY_MS) };
  }
  if (window === "future") {
    return { start: new Date(NOW.getTime() + DAY_MS), end: new Date(NOW.getTime() + 3 * DAY_MS) };
  }
  return { start: new Date(NOW.getTime() - DAY_MS), end: new Date(NOW.getTime() + DAY_MS) };
}

/** Creează cumpărătorul variantei și îi umple coșul; întoarce proprietarul coșului. */
export async function fillFor(
  h: Harness,
  variant: Variant,
  items: Array<{ variantId: string; quantity?: string }>,
): Promise<{ owner: CartOwner; userId: string | null }> {
  if (variant === "guest") {
    const owner = await h.fill(
      items.map((item) => ({
        variantId: item.variantId,
        ...(item.quantity ? { quantity: q(item.quantity) } : {}),
      })),
    );
    return { owner, userId: null };
  }
  const user = await createUser(h.tx, true);
  if (variant === "fidel" || variant === "vip" || variant === "partner") {
    const group = await h.tx.customerGroup.create({
      data: {
        name: `Paritate ${variant}`,
        slug: `paritate-${variant}-${randomUUID()}`,
        ...TEST_GROUPS[variant],
      },
    });
    await h.tx.user.update({ where: { id: user.id }, data: { customerGroupId: group.id } });
  }
  if (variant === "standard") {
    // grupul de sistem «Client standard» (nu presupun seed: îl creez dacă lipsește) atribuit clientului
    const system =
      (await h.tx.customerGroup.findFirst({ where: { isSystem: true } })) ??
      (await h.tx.customerGroup.create({
        data: { name: "Client standard", slug: "client-standard", isSystem: true },
      }));
    await h.tx.user.update({ where: { id: user.id }, data: { customerGroupId: system.id } });
  }
  const owner: CartOwner = { kind: "user", userId: user.id };
  for (const item of items) {
    await h.cart.add(owner, {
      variantId: item.variantId,
      quantity: item.quantity ? q(item.quantity) : "minimum",
    });
  }
  return { owner, userId: user.id };
}
