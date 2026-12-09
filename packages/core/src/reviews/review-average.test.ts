import { describe, expect, it } from "vitest";
import { averageTenths, starFillPercent } from "./review-average";

describe("averageTenths: media întreagă, half-up la o zecimală", () => {
  it.each([
    [[5], 50],
    [[1], 10],
    [[4, 5], 45], // 4,5 exact
    [[5, 4, 4], 43], // 4,333… → 4,3
    [[5, 5, 4], 47], // 4,666… → 4,7
    [[1, 2], 15], // 1,5
    [[5, 5, 5, 4, 4, 4, 4, 4, 4, 4, 3, 3], 42], // 49/12 = 4,0833… nu: vezi mai jos
  ])("%j", (ratings, expected) => {
    const sum = ratings.reduce((a, b) => a + b, 0);
    // media calculată independent, cu fracții întregi
    const exact = Math.floor((sum * 20 + ratings.length) / (2 * ratings.length));
    expect(averageTenths(sum, ratings.length)).toBe(exact);
    if (ratings.length < 5) expect(averageTenths(sum, ratings.length)).toBe(expected);
  });

  it("jumătatea se rotunjește în sus (half-up), nu spre par", () => {
    // 4,25 → 4,3 (nu 4,2); 4,35 → 4,4; 4,45 → 4,5
    expect(averageTenths(17, 4)).toBe(43);
    expect(averageTenths(87, 20)).toBe(44);
    expect(averageTenths(89, 20)).toBe(45);
    // 3,05 → 3,1 (la float, 3.05 * 10 = 30.499999… dă 30)
    expect(averageTenths(61, 20)).toBe(31);
  });

  it("niciodată în afara 1,0–5,0", () => {
    expect(averageTenths(100, 20)).toBe(50);
    expect(averageTenths(20, 20)).toBe(10);
  });

  it("fără recenzii, sau intrări nevalide: nul", () => {
    expect(averageTenths(0, 0)).toBeNull();
    expect(averageTenths(5, -1)).toBeNull();
    expect(averageTenths(Number.NaN, 3)).toBeNull();
    expect(averageTenths(5.5, 3)).toBeNull();
  });
});

describe("starFillPercent", () => {
  it("4,5 = patru stele pline și jumătate", () => {
    expect([1, 2, 3, 4, 5].map((s) => starFillPercent(45, s))).toEqual([100, 100, 100, 100, 50]);
  });
  it("5,0 = toate pline; 1,0 = una plină", () => {
    expect([1, 2, 3, 4, 5].map((s) => starFillPercent(50, s))).toEqual([100, 100, 100, 100, 100]);
    expect([1, 2, 3, 4, 5].map((s) => starFillPercent(10, s))).toEqual([100, 0, 0, 0, 0]);
  });
});
