import type { Discount } from "@ecom/db";
import type { PricingCoupon } from "../pricing/engine";
import type { DiscountRule, DiscountType } from "./discount-rules";

/** Rândul din bază în formele cerute de motorul de prețuri și de regulile de valabilitate. */
export function engineCouponOf(row: Discount): PricingCoupon {
  const discount: PricingCoupon["discount"] =
    row.type === "percent"
      ? { type: "percent", bps: row.percentBps ?? 0 }
      : row.type === "fixed"
        ? { type: "fixed", amountMinor: row.amountMinor ?? 0 }
        : { type: "free_shipping" };
  return {
    code: row.code,
    discount,
    maxDiscountMinor: row.maxDiscountMinor,
    notForDiscountedGroups: row.notForDiscountedGroups,
    excludedProductIds: row.excludedProductIds,
    excludedCategoryIds: row.excludedCategoryIds,
    minSubtotalMinor: row.minSubtotalMinor,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
  };
}

export const ruleOf = (row: Discount): DiscountRule => ({
  type: row.type as DiscountType,
  isActive: row.isActive,
  startsAt: row.startsAt,
  endsAt: row.endsAt,
  customerGroupIds: row.customerGroupIds,
  notForDiscountedGroups: row.notForDiscountedGroups,
  firstOrderOnly: row.firstOrderOnly,
  usageLimit: row.usageLimit,
  usageLimitPerCustomer: row.usageLimitPerCustomer,
});
