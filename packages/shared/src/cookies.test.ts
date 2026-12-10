import { describe, expect, it } from "vitest";
import { COOKIE_REGISTRY } from "./cookies";
import { cookiePurposesRo } from "./legal-texts-ro";

/** Registrul cookie-urilor (Faza 16d, extins în 17d cu cele ale Google Analytics). */
describe("registrul cookie-urilor", () => {
  it("cookie-urile Google Analytics sunt înregistrate: _ga și _ga_*, categoria «analytics», ale Google, 2 ani, citibile din JavaScript", () => {
    for (const name of ["_ga", "_ga_*"]) {
      const entry = COOKIE_REGISTRY.find((cookie) => cookie.name === name);
      expect(entry, name).toBeDefined();
      expect(entry).toMatchObject({
        category: "analytics",
        purpose: "analytics",
        provider: "google",
        httpOnly: false,
        duration: { seconds: 2 * 365 * 24 * 60 * 60 },
      });
    }
  });

  it("fiecare cookie are textul lui de scop în română", () => {
    for (const cookie of COOKIE_REGISTRY) {
      expect(cookiePurposesRo[cookie.purpose], cookie.name).toMatch(/\S/);
    }
  });

  it("cele necesare sunt ale magazinului, nu cer acord; cele care cer acord sunt ale altor firme", () => {
    for (const cookie of COOKIE_REGISTRY) {
      if (cookie.category === "necessary") expect(cookie.provider, cookie.name).toBe("own");
      else expect(cookie.provider, cookie.name).not.toBe("own");
    }
  });

  it("numele sunt unice", () => {
    const names = COOKIE_REGISTRY.map((cookie) => cookie.name);
    expect(new Set(names).size).toBe(names.length);
  });
});
