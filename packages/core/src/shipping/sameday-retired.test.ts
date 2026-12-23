import { describe, expect, it } from "vitest";
import { SHIPPING_PROVIDER_CODES } from "@ecom/shared";
import { getSettingSchema } from "../settings/registry";
import { CARRIERS, isCarrierCode } from "./carrier-config";
import { pickupStartedAt } from "./late-shipments";

/**
 * Sameday direct a fost scos (mini-faza `woot`, 2026-12-23): wootPRO e singurul curier integrat. Configurările și expedierile vechi
 * cu `sameday` nu trebuie să strice nimic; nu se mai folosesc la tarife sau AWB.
 */
describe("Sameday direct scos din codul curierilor", () => {
  it("curierii cunoscuți: wootPRO și DEMO", () => {
    expect([...SHIPPING_PROVIDER_CODES]).toEqual(["wootpro", "demo"]);
    expect(Object.keys(CARRIERS).sort()).toEqual(["demo", "wootpro"]);
    expect(isCarrierCode("sameday")).toBe(false);
  });

  it("evenimentele unei expedieri vechi nu se mai interpretează: se cade pe data creării", () => {
    const events = [
      { code: "4", label: "Colet preluat de curier", occurredAt: new Date("2030-06-18T09:00:00Z") },
    ];
    expect(pickupStartedAt("sameday", events)).toBeNull();
  });
});

describe("setarea shipping.carrier cu o valoare veche", () => {
  const schema = getSettingSchema("shipping.carrier")!;

  it("«sameday» salvat înainte se citește ca «niciun curier», fără eroare", () => {
    const parsed = schema.safeParse("sameday");
    expect(parsed.success).toBe(true);
    expect(parsed.data).toBe("");
  });

  it("valorile actuale și valoarea implicită rămân", () => {
    for (const value of ["", "wootpro", "demo"]) {
      expect(schema.safeParse(value).data).toBe(value);
    }
    expect(schema.safeParse(undefined).data).toBe("");
  });

  it("o valoare necunoscută rămâne o eroare (nu se înlocuiește pe tăcute)", () => {
    for (const value of ["cargus", "Sameday", " sameday", 1, null]) {
      expect(schema.safeParse(value).success, String(value)).toBe(false);
    }
  });
});
