import type { ConsentChoices } from "./consent";

/**
 * Consent Mode v2 (Faza 16d): cele șapte semnale pe care le citesc etichetele Google, deduse din alegerea vizitatorului.
 * Fără alegere, TOATE sunt refuzate (starea implicită, trimisă înaintea oricărei etichete). «Securitate» ține de
 * cookie-urile strict necesare; «funcționalitate» nu are o categorie care să-l ceară, deci nu se acordă.
 */
export const CONSENT_MODE_SIGNALS = [
  "ad_storage",
  "analytics_storage",
  "ad_user_data",
  "ad_personalization",
  "functionality_storage",
  "personalization_storage",
  "security_storage",
] as const;
export type ConsentModeSignal = (typeof CONSENT_MODE_SIGNALS)[number];
export type ConsentModeState = Record<ConsentModeSignal, "granted" | "denied">;

export function consentModeState(choices: ConsentChoices | null): ConsentModeState {
  const of = (given: boolean) => (given ? "granted" : "denied");
  const marketing = of(choices?.marketing === true);
  return {
    ad_storage: marketing,
    analytics_storage: of(choices?.analytics === true),
    ad_user_data: marketing,
    ad_personalization: marketing,
    functionality_storage: "denied",
    personalization_storage: marketing,
    security_storage: of(choices !== null),
  };
}
