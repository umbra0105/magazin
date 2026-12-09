import { describe, expect, it } from "vitest";
import { leiToMinor, minorToLei } from "./lei";

describe("lei ↔ bani întregi", () => {
  it.each([
    ["", null],
    ["  ", null],
    ["300", 30_000],
    ["300,5", 30_050],
    ["300.50", 30_050],
    ["0,99", 99],
    ["1 250", 125_000],
  ])("«%s» → %s", (raw, expected) => {
    expect(leiToMinor(raw)).toBe(expected);
  });
  it.each(["abc", "-5", "1,234", "12,", "1e5", "10 lei"])("«%s» nu e o sumă", (raw) => {
    expect(leiToMinor(raw)).toBeUndefined();
  });
  it("minorToLei: întoarcerea în text", () => {
    expect(minorToLei(null)).toBe("");
    expect(minorToLei(30_000)).toBe("300");
    expect(minorToLei(30_050)).toBe("300,50");
    expect(minorToLei(99)).toBe("0,99");
  });
});
