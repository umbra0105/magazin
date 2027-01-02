import { describe, expect, it } from "vitest";
import { getStoreMessages } from "./store";

/**
 * Pagina de confirmare (mini-faza `reparatii-proba`): textul despre email e adevărat și când emailul e configurat, și când
 * nu e. Nu spune că emailul nu se trimite și nu promite că a plecat.
 */
describe("textul despre email din pagina de confirmare", () => {
  const text = getStoreMessages().storefront.order.nextEmail;

  it("nu spune că emailul de confirmare nu se trimite", () => {
    expect(text).not.toMatch(/nu se trimite/i);
  });

  it("nu promite un email trimis", () => {
    expect(text).not.toMatch(/ți-am trimis|vei primi|am trimis/i);
  });

  it("spune unde se găsește comanda dacă emailul nu ajunge", () => {
    expect(text).toMatch(/nu ajunge/i);
    expect(text).toContain("Urmărește comanda");
  });
});
