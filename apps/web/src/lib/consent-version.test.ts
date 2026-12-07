import { describe, expect, it } from "vitest";
import { CONSENT_CATEGORIES, CONSENT_VERSION } from "./consent";

/**
 * Versiunea acordului pentru cookie-uri e legată de categorii: la o categorie nouă (sau scoasă) versiunea crește, ca
 * alegerea veche să nu mai valoreze și bannerul să reapară. O schimbare a categoriilor se trece aici, cu versiunea ei;
 * rândurile vechi nu se editează.
 */
const CATEGORIES_BY_VERSION: Readonly<Record<number, readonly string[]>> = {
  1: ["analytics", "marketing"],
};

describe("versiunea acordului și categoriile", () => {
  it("categoriile de azi sunt exact cele ale versiunii curente", () => {
    expect([...CONSENT_CATEGORIES]).toEqual(CATEGORIES_BY_VERSION[CONSENT_VERSION]);
  });

  it("versiunea curentă e cea mai mare din istoric și fiecare versiune schimbă categoriile", () => {
    const versions = Object.keys(CATEGORIES_BY_VERSION).map(Number);
    expect(CONSENT_VERSION).toBe(Math.max(...versions));
    const seen = versions.map((version) => JSON.stringify(CATEGORIES_BY_VERSION[version]));
    expect(new Set(seen).size).toBe(seen.length);
  });
});
