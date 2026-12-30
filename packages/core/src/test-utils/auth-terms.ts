import { getDb } from "@ecom/db";
import { readCheckoutConsent } from "../orders/consent";

/** Ce trimite formularul de creare a contului când clientul bifează acordul valabil acum (citit din baza de test). */
export async function acceptedTerms(): Promise<{ acceptTerms: true; termsVersion: string }> {
  return { acceptTerms: true, termsVersion: (await readCheckoutConsent(getDb())).version };
}
