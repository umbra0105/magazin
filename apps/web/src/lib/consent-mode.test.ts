import { describe, expect, it } from "vitest";
import { CONSENT_MODE_SIGNALS, consentModeState } from "./consent-mode";

/** Consent Mode v2 (Faza 16d): cele șapte semnale, deduse din alegerea vizitatorului. Implicit, totul e refuzat. */
describe("consentModeState", () => {
  it("are exact cele șapte semnale", () => {
    expect([...CONSENT_MODE_SIGNALS].sort()).toEqual([
      "ad_personalization",
      "ad_storage",
      "ad_user_data",
      "analytics_storage",
      "functionality_storage",
      "personalization_storage",
      "security_storage",
    ]);
    expect(Object.keys(consentModeState(null)).sort()).toEqual([...CONSENT_MODE_SIGNALS].sort());
  });

  it("fără alegere (implicit): toate refuzate", () => {
    expect(new Set(Object.values(consentModeState(null)))).toEqual(new Set(["denied"]));
  });

  it.each([
    [false, false],
    [true, false],
    [false, true],
    [true, true],
  ])("alegerea statistici=%s, marketing=%s", (analytics, marketing) => {
    const of = (given: boolean) => (given ? "granted" : "denied");
    expect(consentModeState({ analytics, marketing })).toEqual({
      analytics_storage: of(analytics),
      ad_storage: of(marketing),
      ad_user_data: of(marketing),
      ad_personalization: of(marketing),
      personalization_storage: of(marketing),
      // fără categorie care să-l ceară: nu se acordă
      functionality_storage: "denied",
      // strict necesar, ca restul cookie-urilor necesare
      security_storage: "granted",
    });
  });
});
