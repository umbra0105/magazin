import { describe, expect, it } from "vitest";
import { emptyDiscountValues, toDiscountPayload, toDiscountValues } from "./discount-form";

describe("formularul de cupon: din ce scrie omul în ce primește serverul", () => {
  it("lei și procente devin bani și puncte de bază; gol devine nul", () => {
    const result = toDiscountPayload({
      ...emptyDiscountValues,
      name: " Vară ",
      percent: "12,5",
      minSubtotal: "1 000",
      maxDiscount: "50,50",
      usageLimit: "3",
    });
    expect(result.errors).toEqual({});
    expect(result.payload).toMatchObject({
      name: " Vară ",
      type: "percent",
      percentBps: 1_250,
      amountMinor: null,
      maxDiscountMinor: 5_050,
      minSubtotalMinor: 100_000,
      usageLimit: 3,
      usageLimitPerCustomer: null,
      maxShippingMinor: null,
    });
  });

  it("trimite doar valorile tipului ales", () => {
    const { payload, errors } = toDiscountPayload({
      ...emptyDiscountValues,
      type: "free_shipping",
      percent: "abc",
      amount: "abc",
      maxShipping: "20",
    });
    expect(errors).toEqual({});
    expect(payload).toMatchObject({
      percentBps: null,
      amountMinor: null,
      maxShippingMinor: 2_000,
    });
  });

  it.each([
    [{ percent: "101" }, "percentBps"],
    [{ percent: "unu" }, "percentBps"],
    [{ type: "fixed" as const, amount: "12,345" }, "amountMinor"],
    [{ minSubtotal: "-1" }, "minSubtotalMinor"],
    [{ usageLimit: "1,5" }, "usageLimit"],
    [{ usageLimitPerCustomer: "două" }, "usageLimitPerCustomer"],
  ])("%j are eroarea la câmpul «%s»", (over, path) => {
    const { errors } = toDiscountPayload({ ...emptyDiscountValues, percent: "10", ...over });
    expect(Object.keys(errors)).toEqual([path]);
  });

  it("drumul înapoi: ce vine de la server se scrie în câmpuri la fel", () => {
    const { payload } = toDiscountPayload({
      ...emptyDiscountValues,
      name: "N",
      type: "fixed",
      amount: "25,50",
      usageLimitPerCustomer: "2",
    });
    const values = toDiscountValues(payload);
    expect(values).toMatchObject({ amount: "25,50", percent: "", usageLimitPerCustomer: "2" });
  });
});
