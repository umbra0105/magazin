import { DomainError } from "@ecom/shared";
import { describe, expect, it } from "vitest";
import {
  CHECKOUT_TERMS_CONSENT,
  assertCheckoutConsent,
  composeCheckoutConsent,
  parseConsentVersion,
} from "./consent";

/** Acordul de la comandă (Faza 16d): textul de azi cât nu sunt publicate ambele pagini, apoi legat de versiunile lor. */
const codeOf = (run: () => void): string => {
  try {
    run();
  } catch (error) {
    if (error instanceof DomainError) return error.code;
    throw error;
  }
  return "ok";
};

describe("composeCheckoutConsent", () => {
  it("fără pagini publicate: exact textul și versiunea de azi", () => {
    expect(composeCheckoutConsent([])).toEqual({
      ...CHECKOUT_TERMS_CONSENT,
      pages: null,
      anyPublished: false,
    });
    // alte pagini publicate nu ating acordul
    expect(composeCheckoutConsent([{ kind: "cookies", versionNumber: 3 }]).anyPublished).toBe(
      false,
    );
  });

  it("cu o singură pagină dintre cele două: tot textul de azi, dar se știe că există o publicare", () => {
    for (const kind of ["terms", "privacy"] as const) {
      expect(composeCheckoutConsent([{ kind, versionNumber: 1 }])).toEqual({
        ...CHECKOUT_TERMS_CONSENT,
        pages: null,
        anyPublished: true,
      });
    }
  });

  it("cu ambele: versiunile în referință și în text", () => {
    const consent = composeCheckoutConsent([
      { kind: "privacy", versionNumber: 4 },
      { kind: "cookies", versionNumber: 9 },
      { kind: "terms", versionNumber: 2 },
    ]);
    expect(consent.version).toBe("terms=2;privacy=4");
    expect(consent.pages).toEqual({ terms: 2, privacy: 4 });
    expect(consent.text).toBe(
      "Am citit și sunt de acord cu Termenii și condițiile (versiunea 2) și cu Politica de confidențialitate (versiunea 4).",
    );
    expect(consent.version.length).toBeLessThanOrEqual(50);
  });
});

describe("parseConsentVersion", () => {
  it("citește doar forma exactă, cu versiuni de la 1", () => {
    expect(parseConsentVersion("terms=2;privacy=14")).toEqual({ terms: 2, privacy: 14 });
    for (const bad of [
      "provizoriu-1",
      "demo",
      "",
      "terms=0;privacy=1",
      "terms=1;privacy=0",
      "terms=01;privacy=1",
      "terms=1;privacy=1 ",
      "privacy=1;terms=1",
      "terms=1",
      "terms=-1;privacy=1",
      "terms=9999999999;privacy=1",
    ]) {
      expect(parseConsentVersion(bad), bad).toBeNull();
    }
  });
});

describe("assertCheckoutConsent", () => {
  it("versiunea curentă trece", () => {
    const consent = composeCheckoutConsent([]);
    expect(codeOf(() => assertCheckoutConsent("provizoriu-1", consent))).toBe("ok");
  });

  it("cât nu există publicare, o versiune greșită dă eroarea de azi; de la prima publicare, CHECKOUT_CONSENT_CHANGED", () => {
    const none = composeCheckoutConsent([]);
    expect(codeOf(() => assertCheckoutConsent("versiune-veche", none))).toBe("VALIDATION_ERROR");
    const one = composeCheckoutConsent([{ kind: "terms", versionNumber: 1 }]);
    expect(codeOf(() => assertCheckoutConsent("versiune-veche", one))).toBe(
      "CHECKOUT_CONSENT_CHANGED",
    );
    const both = composeCheckoutConsent([
      { kind: "terms", versionNumber: 1 },
      { kind: "privacy", versionNumber: 1 },
    ]);
    for (const sent of ["provizoriu-1", "terms=1;privacy=2", "terms=2;privacy=1"]) {
      expect(
        codeOf(() => assertCheckoutConsent(sent, both)),
        sent,
      ).toBe("CHECKOUT_CONSENT_CHANGED");
    }
  });
});
