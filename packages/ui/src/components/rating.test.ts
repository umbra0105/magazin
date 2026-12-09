import { describe, expect, it } from "vitest";
import { ratingStarFill } from "./rating";

describe("ratingStarFill: umplerea stelelor din zecimi, fără float", () => {
  it("4,5 = patru stele pline și jumătate", () => {
    expect([1, 2, 3, 4, 5].map((star) => ratingStarFill(45, star))).toEqual([
      100, 100, 100, 100, 50,
    ]);
  });
  it("5,0 = toate pline; 1,0 = una plină; 0 = niciuna", () => {
    expect([1, 2, 3, 4, 5].map((star) => ratingStarFill(50, star))).toEqual([
      100, 100, 100, 100, 100,
    ]);
    expect([1, 2, 3, 4, 5].map((star) => ratingStarFill(10, star))).toEqual([100, 0, 0, 0, 0]);
    expect([1, 2, 3, 4, 5].map((star) => ratingStarFill(0, star))).toEqual([0, 0, 0, 0, 0]);
  });
  it("3,7 = trei pline și 70%", () => {
    expect([1, 2, 3, 4, 5].map((star) => ratingStarFill(37, star))).toEqual([100, 100, 100, 70, 0]);
  });
  it("valori în afara 0–50 sau nefinite sunt strânse", () => {
    expect(ratingStarFill(99, 5)).toBe(100);
    expect(ratingStarFill(-5, 1)).toBe(0);
    expect(ratingStarFill(Number.NaN, 1)).toBe(0);
  });
});
