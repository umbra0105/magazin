import { describe, expect, it } from "vitest";
import { formatTenths, sharePercent } from "./review-format";

describe("formatTenths", () => {
  it.each([
    [45, "ro-RO", "4,5"],
    [50, "ro-RO", "5,0"],
    [10, "ro-RO", "1,0"],
    [43, "ro-RO", "4,3"],
    [45, "en-US", "4.5"],
  ])("%i în %s → %s", (tenths, locale, expected) => {
    expect(formatTenths(tenths, locale)).toBe(expected);
  });
  it("strânge valorile în afara 0–5", () => {
    expect(formatTenths(99, "ro-RO")).toBe("5,0");
    expect(formatTenths(-4, "ro-RO")).toBe("0,0");
  });
});

describe("sharePercent", () => {
  it("procente întregi, 0 fără total", () => {
    expect(sharePercent(1, 3)).toBe(33);
    expect(sharePercent(2, 3)).toBe(67);
    expect(sharePercent(3, 3)).toBe(100);
    expect(sharePercent(0, 5)).toBe(0);
    expect(sharePercent(5, 0)).toBe(0);
  });
});
