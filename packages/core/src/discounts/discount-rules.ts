import type { CouponOutcome } from "../pricing/engine";

/**
 * Valabilitatea unui cupon pentru un coș anume (Faza 17a). Funcție pură: ceasul și toate faptele vin ca intrare, aceeași
 * regulă la aplicarea în coș și la plasarea comenzii. Valoarea minimă și liniile eligibile le judecă motorul de prețuri
 * (`outcome`), ca să nu existe un al doilea calcul.
 *
 * Ordinea contează: tot ce ar spune dacă un cod există (oprit, neînceput, expirat, epuizat) dă UN SINGUR răspuns,
 * `unavailable`, același ca pentru un cod inexistent. Motivele specifice apar doar pentru un cod disponibil.
 */
export type DiscountType = "percent" | "fixed" | "free_shipping";

/** Cuponul unei comenzi, așa cum îl arată recapitularea, contul, administrarea și emailul. */
export interface OrderCouponSummary {
  code: string;
  discountMinor: number;
  shippingDiscountMinor: number;
}

export type DiscountRefusal =
  | "unavailable"
  | "group_not_allowed"
  | "min_subtotal"
  | "no_eligible_lines"
  | "first_order_only"
  | "digital_cart";

export interface DiscountRule {
  type: DiscountType;
  isActive: boolean;
  startsAt: Date | null;
  /** Exclusiv: din acest moment codul nu mai e valabil. */
  endsAt: Date | null;
  /** Gol = toate grupurile. */
  customerGroupIds: readonly string[];
  notForDiscountedGroups: boolean;
  firstOrderOnly: boolean;
  usageLimit: number | null;
  usageLimitPerCustomer: number | null;
}

export interface DiscountContext {
  now: Date;
  customerGroupId: string | null;
  pricingType: "none" | "discount" | "cost_plus";
  /** Verdictul motorului de prețuri pentru acest cupon pe liniile coșului. */
  outcome: CouponOutcome | null;
  /** Utilizările active ale codului, în total și ale acestui client. */
  activeUsages: number;
  customerUsages: number;
  /** `null` = nu se știe încă (oaspete fără email scris): se verifică la plasare. */
  hasPriorOrder: boolean | null;
  hasPhysicalLines: boolean;
}

export type DiscountVerdict = { ok: true } | { ok: false; reason: DiscountRefusal };

const no = (reason: DiscountRefusal): DiscountVerdict => ({ ok: false, reason });

/** Codul e pornit, în interval și neepuizat: singurele lucruri despre care un străin nu află nimic. */
export function discountAvailable(
  rule: DiscountRule,
  context: Pick<DiscountContext, "now" | "activeUsages" | "customerUsages">,
): boolean {
  const at = context.now.getTime();
  return (
    rule.isActive &&
    (rule.startsAt === null || at >= rule.startsAt.getTime()) &&
    (rule.endsAt === null || at < rule.endsAt.getTime()) &&
    (rule.usageLimit === null || context.activeUsages < rule.usageLimit) &&
    (rule.usageLimitPerCustomer === null || context.customerUsages < rule.usageLimitPerCustomer)
  );
}

export function validateDiscount(rule: DiscountRule, context: DiscountContext): DiscountVerdict {
  if (!discountAvailable(rule, context)) return no("unavailable");
  const group = context.customerGroupId;
  if (rule.customerGroupIds.length > 0 && (!group || !rule.customerGroupIds.includes(group))) {
    return no("group_not_allowed");
  }
  if (rule.notForDiscountedGroups && context.pricingType !== "none") {
    return no("group_not_allowed");
  }
  if (context.outcome?.status === "rejected") {
    if (context.outcome.reason === "min_subtotal") return no("min_subtotal");
    if (context.outcome.reason === "no_eligible_lines") return no("no_eligible_lines");
  }
  if (rule.firstOrderOnly && context.hasPriorOrder === true) return no("first_order_only");
  if (rule.type === "free_shipping" && !context.hasPhysicalLines) return no("digital_cart");
  return { ok: true };
}
