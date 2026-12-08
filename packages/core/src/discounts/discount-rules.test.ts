import { describe, expect, it } from "vitest";
import type { CouponOutcome } from "../pricing/engine";
import { validateDiscount, type DiscountContext, type DiscountRule } from "./discount-rules";

/** Valabilitatea unui cupon (Faza 17a): funcție pură, cu ceasul injectat; toate datele pleacă din NOW. */
const NOW = new Date("2026-06-01T10:00:00.000Z");
const at = (ms: number): Date => new Date(NOW.getTime() + ms);

const rule = (over: Partial<DiscountRule> = {}): DiscountRule => ({
  type: "percent",
  isActive: true,
  startsAt: null,
  endsAt: null,
  customerGroupIds: [],
  notForDiscountedGroups: false,
  firstOrderOnly: false,
  usageLimit: null,
  usageLimitPerCustomer: null,
  ...over,
});

const applied: CouponOutcome = { status: "applied", code: "X", discountMinor: 100 };
const refused = (reason: "min_subtotal" | "no_eligible_lines"): CouponOutcome => ({
  status: "rejected",
  code: "X",
  reason,
});

const context = (over: Partial<DiscountContext> = {}): DiscountContext => ({
  now: NOW,
  customerGroupId: null,
  pricingType: "none",
  outcome: applied,
  activeUsages: 0,
  customerUsages: 0,
  hasPriorOrder: false,
  hasPhysicalLines: true,
  ...over,
});

const reason = (r: Partial<DiscountRule>, c: Partial<DiscountContext> = {}) => {
  const verdict = validateDiscount(rule(r), context(c));
  return verdict.ok ? null : verdict.reason;
};

describe("un singur răspuns pentru codul care nu e disponibil", () => {
  it.each([
    ["oprit", { isActive: false }, {}],
    ["neînceput", { startsAt: at(1) }, {}],
    ["expirat", { endsAt: at(-1) }, {}],
    ["expirat exact la capăt (sfârșit exclusiv)", { endsAt: at(0) }, {}],
    ["epuizat", { usageLimit: 3 }, { activeUsages: 3 }],
    ["limita pe client atinsă", { usageLimitPerCustomer: 1 }, { customerUsages: 1 }],
  ])("%s", (_label, r, c) => {
    expect(reason(r, c)).toBe("unavailable");
  });

  it("la limită, încă e valabil", () => {
    expect(reason({ startsAt: at(0), endsAt: at(1) })).toBeNull();
    expect(reason({ usageLimit: 3 }, { activeUsages: 2 })).toBeNull();
    expect(reason({ usageLimitPerCustomer: 2 }, { customerUsages: 1 })).toBeNull();
  });

  it("vine înaintea oricărui motiv specific", () => {
    expect(
      reason(
        { isActive: false, customerGroupIds: ["alt"], firstOrderOnly: true },
        { outcome: refused("min_subtotal"), hasPriorOrder: true },
      ),
    ).toBe("unavailable");
  });
});

describe("motivele spuse doar pentru un cod disponibil", () => {
  it("grupul de clienți nu e printre cele permise", () => {
    expect(reason({ customerGroupIds: ["vip"] })).toBe("group_not_allowed");
    expect(reason({ customerGroupIds: ["vip"] }, { customerGroupId: "alt" })).toBe(
      "group_not_allowed",
    );
    expect(reason({ customerGroupIds: ["vip"] }, { customerGroupId: "vip" })).toBeNull();
  });

  it.each(["discount", "cost_plus"] as const)("blocat pentru grupurile %s", (pricingType) => {
    expect(reason({ notForDiscountedGroups: true }, { pricingType })).toBe("group_not_allowed");
    expect(reason({ notForDiscountedGroups: false }, { pricingType })).toBeNull();
  });

  it("valoarea minimă și liniile eligibile vin de la motorul de prețuri", () => {
    expect(reason({}, { outcome: refused("min_subtotal") })).toBe("min_subtotal");
    expect(reason({}, { outcome: refused("no_eligible_lines") })).toBe("no_eligible_lines");
  });

  it("doar prima comandă", () => {
    expect(reason({ firstOrderOnly: true }, { hasPriorOrder: true })).toBe("first_order_only");
    expect(reason({ firstOrderOnly: true }, { hasPriorOrder: false })).toBeNull();
    // oaspetele care încă nu și-a scris emailul: se verifică la plasare
    expect(reason({ firstOrderOnly: true }, { hasPriorOrder: null })).toBeNull();
    expect(reason({}, { hasPriorOrder: true })).toBeNull();
  });

  it("transportul gratuit cere produse fizice", () => {
    expect(reason({ type: "free_shipping" }, { hasPhysicalLines: false })).toBe("digital_cart");
    expect(reason({ type: "percent" }, { hasPhysicalLines: false })).toBeNull();
  });
});
