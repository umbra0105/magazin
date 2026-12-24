import { describe, expect, it } from "vitest";
import { formatMoney, formatStoreMoney } from "./money-input";

const plain = (text: string) => text.replace(/\s/g, " ");

describe("suma din vitrină", () => {
  it("în lei românești se scrie «lei», cu aceeași sumă", () => {
    expect(plain(formatStoreMoney(19950, "RON", "ro-RO"))).toBe("199,50 lei");
    expect(plain(formatStoreMoney(123456789, "RON", "ro-RO"))).toBe("1.234.567,89 lei");
    expect(plain(formatStoreMoney(-100, "RON", "ro-RO"))).toBe("-1,00 lei");
  });

  it("altă monedă rămâne cum o scrie formatarea ei", () => {
    expect(formatStoreMoney(19950, "EUR", "ro-RO")).toBe(formatMoney(19950, "EUR", "ro-RO"));
  });

  it("formatarea din administrare nu se schimbă", () => {
    expect(plain(formatMoney(19950, "RON", "ro-RO"))).toBe("199,50 RON");
  });
});
