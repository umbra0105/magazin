import { describe, expect, it } from "vitest";
import { formatMoneyInput } from "./money-input";
import { parseDenominations } from "./voucher-denominations";

/** Valorile de vânzare ale voucherelor, scrise de admin în lei (Faza 15c): virgula desparte valorile sau zecimalele. */
describe("citirea valorilor de vânzare", () => {
  it.each([
    ["200, 500, 1000", [20_000, 50_000, 100_000]],
    ["200,500,1000", [20_000, 50_000, 100_000]],
    ["200; 500; 1000", [20_000, 50_000, 100_000]],
    ["200,50; 500", [20_050, 50_000]],
    ["200,50, 500", [20_050, 50_000]],
    ["200\n500", [20_000, 50_000]],
  ])("«%s»", (text, expected) => {
    expect(parseDenominations(text)).toEqual(expected);
  });

  it("ce afișează formularul se citește la loc la fel", () => {
    const values = [20_000, 50_050, 1_234_567];
    expect(parseDenominations(values.map((v) => formatMoneyInput(v)).join("; "))).toEqual(values);
  });

  it.each([["abc"], ["200; abc"], ["-5"]])("«%s» e greșit", (text) => {
    expect(parseDenominations(text)).toBeNull();
  });
});
