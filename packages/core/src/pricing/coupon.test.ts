import { describe, expect, it } from "vitest";
import { netFromGross, quantityFromTicks, vatFromGross } from "@ecom/shared";
import { couponCapMinor, couponLineAmounts, couponShippingMinor } from "./coupon";
import {
  priceLines,
  type PricingCoupon,
  type PricingLineInput,
  type PricingOptions,
} from "./engine";

/**
 * Extinderea motorului pentru cupoane (Faza 17a): plafonul reducerii, minimul de plată, liniile care nu primesc cupon și
 * forma în care cuponul se scrie pe linia comenzii. Regulile de dinainte au testele lor în `engine.test.ts`.
 */
const NOW = new Date("2026-06-01T10:00:00.000Z");
const ONE = quantityFromTicks(10_000n);

const line = (key: string, priceMinor: number, over: Partial<PricingLineInput> = {}) => ({
  key,
  productId: `p-${key}`,
  categoryIds: ["c1"],
  basis: "unit" as const,
  priceMinor,
  salePriceMinor: null,
  quantity: ONE,
  step: ONE,
  taxRateBps: 2100,
  excludeFromGroupDiscount: false,
  ...over,
});

const percent = (bps: number, over: Partial<PricingCoupon> = {}): PricingCoupon => ({
  code: "TEST",
  discount: { type: "percent", bps },
  notForDiscountedGroups: false,
  excludedProductIds: [],
  excludedCategoryIds: [],
  minSubtotalMinor: null,
  startsAt: null,
  endsAt: null,
  ...over,
});
const fixed = (amountMinor: number, over: Partial<PricingCoupon> = {}) =>
  percent(1, { discount: { type: "fixed", amountMinor }, ...over });

const price = (
  lines: PricingLineInput[],
  coupon: PricingCoupon | null,
  over: Partial<PricingOptions> = {},
) =>
  priceLines(lines, {
    applySale: true,
    group: { pricingType: "none" },
    coupon,
    now: NOW,
    maxLineMinor: 1_000_000_000,
    ...over,
  });

const discounts = (result: ReturnType<typeof price>) => result.lines.map((l) => l.couponMinor);

describe("plafonul reducerii pe comandă", () => {
  const cart = [line("a", 10_000), line("b", 5_000)];

  it("procentul peste plafon se împarte ca o sumă fixă egală cu plafonul", () => {
    const result = price(cart, percent(2_000, { maxDiscountMinor: 1_000 }));
    expect(discounts(result)).toEqual([667, 333]);
    expect(result.totals).toMatchObject({ couponMinor: 1_000, totalMinor: 14_000 });
    expect(result.coupon).toMatchObject({ status: "applied", discountMinor: 1_000 });
  });

  it("sub plafon, rezultatul e identic cu cel fără plafon", () => {
    expect(price(cart, percent(1_000, { maxDiscountMinor: 5_000 }))).toEqual(
      price(cart, percent(1_000)),
    );
  });

  it("limitează și suma fixă", () => {
    const result = price(cart, fixed(4_000, { maxDiscountMinor: 1_500 }));
    expect(discounts(result)).toEqual([1_000, 500]);
  });

  it("minimul de plată (plafonul dat de apelant) câștigă când e mai mic", () => {
    const result = price(cart, fixed(50_000, { maxDiscountMinor: 20_000 }), {
      maxCouponMinor: 14_900,
    });
    expect(result.totals).toMatchObject({ couponMinor: 14_900, totalMinor: 100 });
    for (const l of result.lines) expect(l.totalMinor).toBeGreaterThanOrEqual(0);
  });

  it("plafon 0: cuponul nu schimbă nimic", () => {
    const result = price(cart, percent(1_000), { maxCouponMinor: 0 });
    expect(discounts(result)).toEqual([0, 0]);
    expect(result.totals.totalMinor).toBe(15_000);
  });

  it("oricare ar fi sumele, reducerea unei linii nu depășește valoarea ei, iar suma e exactă", () => {
    const odd = [line("a", 1), line("b", 333), line("c", 7), line("d", 99_999)];
    for (const cap of [1, 2, 339, 340, 100_339, 100_340]) {
      const result = price(odd, percent(10_000, { maxDiscountMinor: cap }));
      expect(result.totals.couponMinor).toBe(Math.min(cap, 100_340));
      for (const l of result.lines) {
        expect(l.couponMinor).toBeGreaterThanOrEqual(0);
        expect(l.couponMinor).toBeLessThanOrEqual(l.afterGroupMinor);
      }
    }
  });
});

describe("o singură rotunjire pe linie", () => {
  it("procentul se aplică pe valoarea exactă a liniei, nu pe cea deja rotunjită", () => {
    const half = quantityFromTicks(5_000n);
    // 0,5 × 3,33 lei = 166,5 bani; 50% = 83,25 → 83 (rotunjind întâi s-ar ajunge la 84)
    const [priced] = price([line("a", 333, { quantity: half, step: half })], percent(5_000)).lines;
    expect([priced!.afterGroupMinor, priced!.totalMinor, priced!.couponMinor]).toEqual([
      167, 83, 84,
    ]);
  });
});

describe("liniile care nu primesc cupon (voucherul cadou cumpărat)", () => {
  const gift = line("g", 20_000, { couponExcluded: true });

  it("nu primesc reducere, nici din procent, nici din sumă fixă", () => {
    expect(discounts(price([line("a", 10_000), gift], percent(1_000)))).toEqual([1_000, 0]);
    expect(discounts(price([line("a", 10_000), gift], fixed(15_000)))).toEqual([10_000, 0]);
  });

  it("nu se socotesc la valoarea minimă", () => {
    const result = price([line("a", 10_000), gift], percent(1_000, { minSubtotalMinor: 10_001 }));
    expect(result.coupon).toMatchObject({ status: "rejected", reason: "min_subtotal" });
  });

  it("un coș numai cu ele nu are nicio linie eligibilă", () => {
    expect(price([gift], percent(1_000)).coupon).toMatchObject({
      status: "rejected",
      reason: "no_eligible_lines",
    });
  });
});

describe("cât poate lua un cupon dintr-o comandă (aceeași regulă ca la puncte)", () => {
  it.each([
    [10_000, 0, 100, 9_900],
    [10_000, 2_000, 100, 10_000],
    [10_000, 50, 100, 9_950],
    [50, 0, 100, 0],
    [0, 2_000, 100, 0],
  ])(
    "produse %i, transport %i, minim %i → %i",
    (productsMinor, shippingMinor, minCashMinor, cap) => {
      expect(couponCapMinor({ productsMinor, shippingMinor, minCashMinor })).toBe(cap);
    },
  );
});

describe("transportul gratuit: motorul îi verifică doar condițiile", () => {
  const shipping = (over: Partial<PricingCoupon> = {}) =>
    percent(1, { discount: { type: "free_shipping" }, ...over });

  it("nu atinge liniile", () => {
    const result = price([line("a", 10_000)], shipping());
    expect(result.coupon).toMatchObject({ status: "applied", discountMinor: 0 });
    expect(result.totals).toMatchObject({ couponMinor: 0, totalMinor: 10_000 });
  });

  it("valoarea minimă și excluderile se aplică și lui", () => {
    expect(price([line("a", 10_000)], shipping({ minSubtotalMinor: 10_001 })).coupon).toMatchObject(
      {
        status: "rejected",
        reason: "min_subtotal",
      },
    );
    expect(
      price([line("a", 10_000)], shipping({ excludedProductIds: ["p-a"] })).coupon,
    ).toMatchObject({ status: "rejected", reason: "no_eligible_lines" });
  });
});

describe("cât transport acoperă cuponul", () => {
  const base = {
    offerPriceMinor: 2_500,
    offerKind: "courier" as const,
    lines: [{ productId: "p1", categoryIds: ["c1"], shippingClass: "standard" as const }],
    allowedClasses: ["standard" as const],
    excludedProductIds: [] as string[],
    excludedCategoryIds: [] as string[],
    maxShippingMinor: null,
    productsMinor: 10_000,
    minCashMinor: 100,
  };
  const covered = (over: Partial<Parameters<typeof couponShippingMinor>[0]> = {}) =>
    couponShippingMinor({ ...base, ...over });

  it("tot transportul, sau cât spune plafonul", () => {
    expect(covered()).toBe(2_500);
    expect(covered({ maxShippingMinor: 1_000 })).toBe(1_000);
    expect(covered({ maxShippingMinor: 9_000 })).toBe(2_500);
  });

  it.each([
    ["transportul e deja gratuit (prag atins)", { offerPriceMinor: 0 }],
    ["ridicare din magazin", { offerKind: "pickup" as const }],
    ["coș fără produse fizice", { lines: [] }],
    [
      "o linie cu clasă nepermisă",
      {
        lines: [
          ...base.lines,
          { productId: "p2", categoryIds: [], shippingClass: "pallet" as const },
        ],
      },
    ],
    ["un produs exclus", { excludedProductIds: ["p1"] }],
    ["o categorie exclusă", { excludedCategoryIds: ["c1"] }],
  ])("nimic: %s", (_label, over) => {
    expect(covered(over)).toBe(0);
  });

  it("nu duce comanda sub minimul de plată", () => {
    expect(covered({ productsMinor: 40, minCashMinor: 100 })).toBe(2_440);
    expect(covered({ productsMinor: 0, offerPriceMinor: 80, minCashMinor: 100 })).toBe(0);
  });
});

describe("cum se scrie cuponul pe linia comenzii", () => {
  it("fără cupon, sumele liniei sunt cele ale motorului", () => {
    const [priced] = price([line("a", 12_345)], null).lines;
    expect(couponLineAmounts(priced!)).toEqual({
      lineTotalMinor: 12_345,
      netMinor: priced!.netMinor,
      taxMinor: priced!.vatMinor,
      couponDiscountMinor: 0,
      couponDiscountTaxMinor: 0,
    });
  });

  it("cu cupon și puncte, TVA-ul celor două reduceri e exact TVA-ul extras din suma lor (rândul de pe factură)", () => {
    for (let points = 1; points < 400; points += 1) {
      const [priced] = price([line("a", 12_345)], percent(1_000)).lines;
      const pointsVat = vatFromGross(points, 2100);
      const amounts = couponLineAmounts({
        ...priced!,
        pointsDiscountMinor: points,
        pointsDiscountVatMinor: pointsVat,
      });
      expect(amounts.couponDiscountTaxMinor + pointsVat).toBe(vatFromGross(1_234 + points, 2100));
      expect(amounts.couponDiscountTaxMinor).toBeGreaterThanOrEqual(0);
      expect(amounts.couponDiscountTaxMinor).toBeLessThanOrEqual(amounts.couponDiscountMinor);
    }
  });

  it("cu cupon, linia păstrează valoarea dinainte, iar reducerea are TVA-ul extras din brut", () => {
    const [priced] = price([line("a", 12_345)], percent(1_000)).lines;
    const amounts = couponLineAmounts(priced!);
    expect(amounts).toEqual({
      lineTotalMinor: 12_345,
      netMinor: netFromGross(12_345, 2100),
      taxMinor: vatFromGross(12_345, 2100),
      couponDiscountMinor: 1_234,
      couponDiscountTaxMinor: vatFromGross(1_234, 2100),
    });
    // ce plătește clientul e totalul motorului
    expect(amounts.lineTotalMinor - amounts.couponDiscountMinor).toBe(priced!.totalMinor);
  });
});
