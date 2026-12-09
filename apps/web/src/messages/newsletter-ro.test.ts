import { describe, expect, it } from "vitest";
import { MARKETING_CONSENT_TEXT } from "@ecom/shared/marketing-constants";
import { ro } from "./ro";

/**
 * Textul acordului de marketing (Faza 17c) e UNUL singur: ce vede clientul în subsol, la comandă și în cont e exact ce se salvează
 * la decizie. Mesajele nu îl rescriu.
 */
describe("textul acordului de marketing", () => {
  it("subsolul, comanda și contul arată textul salvat", () => {
    expect(ro.newsletter.consentText).toBe(MARKETING_CONSENT_TEXT);
    expect(ro.newsletter.checkout.label).toBe(MARKETING_CONSENT_TEXT);
    expect(ro.account.profile.marketing).toBe(MARKETING_CONSENT_TEXT);
  });

  it("acoperă mementourile despre coș și dezabonarea", () => {
    expect(MARKETING_CONSENT_TEXT).toContain("mementouri despre produsele rămase în coș");
    expect(MARKETING_CONSENT_TEXT).toContain("dezabona");
  });

  it("răspunsul la înscriere nu spune dacă adresa există (aceeași frază pentru orice adresă)", () => {
    expect(ro.newsletter.footer.sent).toMatch(/Dacă adresa e validă/);
    expect(ro.newsletter.footer.sent).not.toMatch(/deja|existentă|abonat/i);
  });

  it("pagina de dezabonare explică separat cererile de recenzie", () => {
    expect(ro.newsletter.unsubscribe.reviewsNote).toMatch(/recenzie/);
    expect(ro.reviews.unsubscribe.marketingNote).toMatch(/Ofertele/);
  });
});
