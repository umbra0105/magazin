import { describe, expect, it } from "vitest";
import { lowestPriceInWindow, priorPriceBeforeReduction, type PricePoint } from "./price-history";

const day = (n: number): Date => new Date(Date.UTC(2026, 8, 1) + n * 24 * 60 * 60 * 1000);
const point = (price: number, d: number): PricePoint => ({ price, effectiveFrom: day(d) });

// Reducerea se aplică în ziua 60; fereastra de referință e zilele 30..60 (60 exclusiv).
const UNTIL = day(60);

describe("lowestPriceInWindow (Omnibus, 30 de zile)", () => {
  it("fără istoric: null", () => {
    expect(lowestPriceInWindow([], { until: UNTIL })).toBeNull();
  });

  it("prețul în vigoare la începutul ferestrei intră, chiar dacă a fost setat mai demult", () => {
    expect(lowestPriceInWindow([point(19900, 0)], { until: UNTIL })).toBe(19900);
  });

  it("ia minimul dintre prețul de la început și schimbările din fereastră", () => {
    const history = [point(19900, 0), point(17900, 40), point(18900, 50)];
    expect(lowestPriceInWindow(history, { until: UNTIL })).toBe(17900);
  });

  it("un preț mai mic dinaintea ferestrei, înlocuit înainte de început, nu intră", () => {
    // 15000 a fost valabil doar între zilele 10 și 20: în afara ferestrei
    const history = [point(19900, 0), point(15000, 10), point(19900, 20)];
    expect(lowestPriceInWindow(history, { until: UNTIL })).toBe(19900);
  });

  it("prețul în vigoare la început e ultimul punct dinaintea lui, nu cel mai mic dintre cele vechi", () => {
    const history = [point(15000, 10), point(19900, 20)];
    expect(lowestPriceInWindow(history, { until: UNTIL })).toBe(19900);
  });

  it("limitele: punctul exact la început intră, cel exact la `until` (prețul redus) nu", () => {
    const atStart = [point(12000, 30), point(25000, 5)];
    expect(lowestPriceInWindow(atStart, { until: UNTIL })).toBe(12000);
    const atUntil = [point(19900, 0), point(9900, 60)];
    expect(lowestPriceInWindow(atUntil, { until: UNTIL })).toBe(19900);
  });

  it("produs nou: doar punctele din fereastră contează; nimic înainte de `until` → null", () => {
    expect(lowestPriceInWindow([point(19900, 45)], { until: UNTIL })).toBe(19900);
    expect(lowestPriceInWindow([point(19900, 70)], { until: UNTIL })).toBeNull();
  });

  it("nu depinde de ordinea punctelor", () => {
    const history = [point(18900, 50), point(19900, 0), point(17900, 40)];
    expect(lowestPriceInWindow(history, { until: UNTIL })).toBe(17900);
  });

  it("fereastra e configurabilă (zile), iar valorile invalide se resping", () => {
    const history = [point(19900, 0), point(17900, 40)];
    expect(lowestPriceInWindow(history, { until: UNTIL, days: 10 })).toBe(17900);
    expect(() => lowestPriceInWindow(history, { until: UNTIL, days: 0 })).toThrow(RangeError);
    expect(() => lowestPriceInWindow([point(199.5, 1)], { until: UNTIL })).toThrow(RangeError);
    expect(() => lowestPriceInWindow([point(-1, 1)], { until: UNTIL })).toThrow(RangeError);
  });
});

describe("priorPriceBeforeReduction (prețul de referință al unei reduceri afișate)", () => {
  // aici «acum» e ziua 60
  const prior = (history: PricePoint[], current: number) =>
    priorPriceBeforeReduction(history, current, UNTIL);

  it("cel mai mic preț din cele 30 de zile DINAINTE de reducere, nu prețul redus însuși", () => {
    expect(prior([point(10_000, 20), point(8_000, 58)], 8_000)).toBe(10_000);
  });

  it("scumpire urmată de «reducere»: rămâne prețul mic de dinaintea scumpirii", () => {
    expect(prior([point(10_000, 20), point(15_000, 50), point(12_000, 59)], 12_000)).toBe(10_000);
  });

  it("reducere adâncită: referința e prețul redus dinainte (reducerea nu se exagerează)", () => {
    expect(prior([point(10_000, 20), point(9_000, 50), point(8_000, 59)], 8_000)).toBe(9_000);
  });

  it("reducerea încă nescrisă în istoric: fereastra se termină acum", () => {
    expect(prior([point(10_000, 20)], 8_000)).toBe(10_000);
  });

  it("fără niciun preț cunoscut dinaintea reducerii: nimic, nu o valoare inventată", () => {
    expect(prior([point(8_000, 55)], 8_000)).toBeNull();
    expect(prior([], 8_000)).toBeNull();
  });

  it("un preț ieșit din vigoare înaintea ferestrei nu contează", () => {
    expect(prior([point(5_000, -30), point(10_000, 0), point(8_000, 58)], 8_000)).toBe(10_000);
  });
});
