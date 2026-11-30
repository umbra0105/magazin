import { describe, expect, it } from "vitest";
import { returnPointsDto } from "./return-points-text";

const FORMAT = { currency: "RON", locale: "ro-RO" };
const spaces = (text: string | null | undefined) => text?.replace(/\s/g, " ");

describe("rândurile «se întorc puncte» de pe ecranul de rambursare a returului", () => {
  it("numărul, în română corectă, și reducerea din puncte aferentă", () => {
    const dto = returnPointsDto({ points: 30, discountMinor: 3_000 }, FORMAT);
    expect(dto?.pointsLine).toBe("Se întorc 30 de puncte clientului");
    expect(spaces(dto?.discountLine)).toBe("Reducerea din puncte aferentă: 30,00 RON");
    expect(returnPointsDto({ points: 3, discountMinor: 0 }, FORMAT)).toEqual({
      pointsLine: "Se întorc 3 puncte clientului",
      discountLine: null,
    });
    expect(returnPointsDto({ points: 1, discountMinor: 150 }, FORMAT)?.pointsLine).toBe(
      "Se întoarce 1 punct clientului",
    );
    expect(returnPointsDto({ points: 0, discountMinor: 99 }, FORMAT)?.pointsLine).toBe(
      "Se întorc 0 puncte clientului",
    );
  });

  it("fără puncte pe comandă nu se afișează nimic", () => {
    expect(returnPointsDto(null, FORMAT)).toBeNull();
  });
});
