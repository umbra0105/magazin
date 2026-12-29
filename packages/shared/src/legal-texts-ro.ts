import type { CookiePurpose } from "./cookies";
import type { LegalKind } from "./legal";

/** La ce folosește fiecare cookie din registru (pentru politica de cookie-uri și pentru interfață). */
export const cookiePurposesRo: Readonly<Record<CookiePurpose, string>> = {
  cart: "ține coșul de cumpărături al vizitatorului care nu e autentificat",
  orderAccess: "permite vederea paginii de confirmare imediat după plasarea comenzii",
  installer: "sesiunea asistentului de instalare a magazinului",
  editing: "modul de editare din magazin (doar pentru personalul magazinului)",
  consent: "reține alegerea despre cookie-uri",
  session: "ține clientul sau personalul magazinului autentificat",
  analytics:
    "măsoară cum este folosit magazinul (Google Analytics), doar dacă ai acceptat cookie-urile de statistici",
};

/** Titlul secțiunii cu formularul-model din politica de retur (de la el se imprimă formularul). */
export const WITHDRAWAL_FORM_HEADING_RO = "Formular de retragere";

/** Numele paginilor legale, folosite de administrare, de vitrină, de subsol și de ciornele noi. */
export const legalTitlesRo: Readonly<Record<LegalKind, string>> = {
  terms: "Termeni și condiții",
  privacy: "Politica de confidențialitate",
  cookies: "Politica de cookie-uri",
  returns: "Politica de retur",
  gdpr: "Drepturile persoanei vizate",
  anpc: "ANPC și SAL",
};

/**
 * Textul bifei de la comandă când acordul e legat de versiunile publicate (Faza 16d). ⚠️ Formularea finală e a avocatului
 * (`docs/INTREBARI-AVOCAT.md` 7.3).
 */
export const checkoutConsentVersionedRo = (terms: number, privacy: number): string =>
  `Am citit și sunt de acord cu Termenii și condițiile (versiunea ${terms}) și cu Politica de confidențialitate (versiunea ${privacy}).`;
