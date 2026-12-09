import type { DiscountInput, DiscountType } from "@ecom/core";
import { getMessages } from "@/messages";
import { bpsToPercentText, parsePercentToBps } from "./customer-group-form";
import { formatMoneyInput, parseMoneyInput } from "./money-input";

/**
 * Formularul de cupon (Faza 17a): ce scrie administratorul (lei, procente, numere) ↔ ce primește serviciul (bani, puncte de
 * bază). Doar conversii; regulile sunt pe server.
 */
export interface DiscountValues {
  name: string;
  code: string;
  type: DiscountType;
  percent: string;
  amount: string;
  maxDiscount: string;
  maxShipping: string;
  freeShippingClasses: string[];
  minSubtotal: string;
  notForDiscountedGroups: boolean;
  firstOrderOnly: boolean;
  customerGroupIds: string[];
  excludedCategoryIds: string[];
  excludedProductIds: string[];
  startsAt: string;
  endsAt: string;
  usageLimit: string;
  usageLimitPerCustomer: string;
  isActive: boolean;
}

export const emptyDiscountValues: DiscountValues = {
  name: "",
  code: "",
  type: "percent",
  percent: "",
  amount: "",
  maxDiscount: "",
  maxShipping: "",
  freeShippingClasses: [],
  minSubtotal: "",
  notForDiscountedGroups: false,
  firstOrderOnly: false,
  customerGroupIds: [],
  excludedCategoryIds: [],
  excludedProductIds: [],
  startsAt: "",
  endsAt: "",
  usageLimit: "",
  usageLimitPerCustomer: "",
  isActive: true,
};

export function toDiscountPayload(values: DiscountValues): {
  payload: DiscountInput;
  errors: Record<string, string>;
} {
  const text = getMessages().admin.discounts.form;
  const errors: Record<string, string> = {};
  const money = (value: string, path: string): number | null => {
    if (value.trim() === "") return null;
    const parsed = parseMoneyInput(value);
    if (parsed === null) errors[path] = text.invalidMoney;
    return parsed;
  };
  const whole = (value: string, path: string): number | null => {
    if (value.trim() === "") return null;
    if (!/^\d{1,7}$/.test(value.trim())) {
      errors[path] = text.invalidNumber;
      return null;
    }
    return Number(value.trim());
  };
  let percentBps: number | null = null;
  if (values.type === "percent" && values.percent.trim() !== "") {
    const parsed = parsePercentToBps(values.percent, 100);
    if (parsed.ok) percentBps = parsed.bps;
    else errors["percentBps"] = text.invalidPercent;
  }
  const shipping = values.type === "free_shipping";
  const payload: DiscountInput = {
    name: values.name,
    code: values.code,
    type: values.type,
    percentBps,
    amountMinor: values.type === "fixed" ? money(values.amount, "amountMinor") : null,
    maxDiscountMinor: shipping ? null : money(values.maxDiscount, "maxDiscountMinor"),
    maxShippingMinor: shipping ? money(values.maxShipping, "maxShippingMinor") : null,
    freeShippingClasses: shipping ? values.freeShippingClasses : [],
    minSubtotalMinor: money(values.minSubtotal, "minSubtotalMinor"),
    notForDiscountedGroups: values.notForDiscountedGroups,
    firstOrderOnly: values.firstOrderOnly,
    customerGroupIds: values.customerGroupIds,
    excludedCategoryIds: values.excludedCategoryIds,
    excludedProductIds: values.excludedProductIds,
    startsAt: values.startsAt,
    endsAt: values.endsAt,
    usageLimit: whole(values.usageLimit, "usageLimit"),
    usageLimitPerCustomer: whole(values.usageLimitPerCustomer, "usageLimitPerCustomer"),
    isActive: values.isActive,
  };
  return { payload, errors };
}

export function toDiscountValues(data: DiscountInput): DiscountValues {
  const money = (minor: number | null) => (minor === null ? "" : formatMoneyInput(minor));
  const whole = (value: number | null) => (value === null ? "" : String(value));
  return {
    name: data.name,
    code: data.code,
    type: data.type,
    percent: data.percentBps === null ? "" : bpsToPercentText(data.percentBps),
    amount: money(data.amountMinor),
    maxDiscount: money(data.maxDiscountMinor),
    maxShipping: money(data.maxShippingMinor),
    freeShippingClasses: [...data.freeShippingClasses],
    minSubtotal: money(data.minSubtotalMinor),
    notForDiscountedGroups: data.notForDiscountedGroups,
    firstOrderOnly: data.firstOrderOnly,
    customerGroupIds: [...data.customerGroupIds],
    excludedCategoryIds: [...data.excludedCategoryIds],
    excludedProductIds: [...data.excludedProductIds],
    startsAt: data.startsAt,
    endsAt: data.endsAt,
    usageLimit: whole(data.usageLimit),
    usageLimitPerCustomer: whole(data.usageLimitPerCustomer),
    isActive: data.isActive,
  };
}
