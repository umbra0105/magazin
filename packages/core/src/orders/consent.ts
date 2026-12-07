import { ValidationError, type LegalKind } from "@ecom/shared";
import { checkoutConsentVersionedRo } from "@ecom/shared/legal-texts-ro";
import type { Db } from "../db-tx";
import { readPublishedLegalVersions } from "../legal/public-reader";
import { OrderError } from "./order-errors";

/**
 * Consimțământul pentru Termeni la checkout: textul exact și versiunea lui se salvează PE COMANDĂ (cu momentul acceptării).
 * Textul și versiunea vin de aici, de pe server, niciodată de la client; interfața afișează exact acest text.
 *
 * Faza 16d: cât timp «Termeni» și «Confidențialitate» nu sunt AMBELE publicate, textul de mai jos și versiunea lui rămân
 * exact cele de dinainte. Cu ambele publicate, acordul e legat de versiunile lor: `terms=<N>;privacy=<M>`.
 *
 * ⚠️ PROVIZORIU: formularea finală vine cu avocatul (`docs/INTREBARI-AVOCAT.md` 7.3). La orice schimbare a textului
 * provizoriu se schimbă și `version`, ca o comandă veche să păstreze textul pe care l-a acceptat clientul.
 */
export const CHECKOUT_TERMS_CONSENT = {
  version: "provizoriu-1",
  text: "Am citit și sunt de acord cu Termenii și condițiile și cu Politica de confidențialitate.",
} as const;

export interface CheckoutConsent {
  version: string;
  text: string;
  /** Versiunile paginilor, când acordul e legat de ele; `null` cât e textul provizoriu. */
  pages: { terms: number; privacy: number } | null;
  /** Există deja o publicare a uneia dintre cele două: o versiune nepotrivită înseamnă că acordul s-a schimbat. */
  anyPublished: boolean;
}

export function composeCheckoutConsent(
  published: readonly { kind: LegalKind; versionNumber: number }[],
): CheckoutConsent {
  const numberOf = (kind: LegalKind) =>
    published.find((page) => page.kind === kind)?.versionNumber ?? null;
  const terms = numberOf("terms");
  const privacy = numberOf("privacy");
  if (terms === null || privacy === null) {
    return {
      ...CHECKOUT_TERMS_CONSENT,
      pages: null,
      anyPublished: terms !== null || privacy !== null,
    };
  }
  return {
    version: `terms=${terms};privacy=${privacy}`,
    text: checkoutConsentVersionedRo(terms, privacy),
    pages: { terms, privacy },
    anyPublished: true,
  };
}

const REFERENCE = /^terms=([1-9]\d{0,8});privacy=([1-9]\d{0,8})$/;

/** Versiunile dintr-o referință salvată pe comandă; `null` pentru orice altă formă (de exemplu `provizoriu-1`). */
export function parseConsentVersion(version: string): { terms: number; privacy: number } | null {
  const match = REFERENCE.exec(version);
  return match ? { terms: Number(match[1]), privacy: Number(match[2]) } : null;
}

/** Acordul valabil ACUM, citit din bază, fără cache. */
export const readCheckoutConsent = async (db: Db): Promise<CheckoutConsent> =>
  composeCheckoutConsent(await readPublishedLegalVersions(db));

/** Refuză un acord dat pe alt text decât cel valabil. Clientul trimite doar versiunea pe care a văzut-o. */
export function assertCheckoutConsent(seen: string, current: CheckoutConsent): void {
  if (seen === current.version) return;
  if (current.anyPublished) {
    throw new OrderError(
      "CHECKOUT_CONSENT_CHANGED",
      "Termenii și condițiile sau Politica de confidențialitate s-au actualizat: reîncarcă pagina, citește textele și bifează din nou.",
      { field: "consent" },
    );
  }
  throw new ValidationError("Textul acordului s-a schimbat: citește-l din nou și bifează", {
    field: "consent",
  });
}
