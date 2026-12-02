import { isPageSlugShape } from "@ecom/core";
import { describe, expect, it } from "vitest";
import { suggestPageSlug } from "./page-slug-suggestion";

describe("adresa propusă din titlu", () => {
  it("scoate diacriticele și semnele, într-o formă acceptată", () => {
    expect(suggestPageSlug("Întrebări frecvente & șuruburi!")).toBe("intrebari-frecvente-suruburi");
    expect(suggestPageSlug("  Despre noi  ")).toBe("despre-noi");
    for (const title of ["Ț", "a".repeat(200), `${"b".repeat(79)} c`]) {
      expect(isPageSlugShape(suggestPageSlug(title)), title).toBe(true);
    }
  });

  it("un titlu fără litere sau cifre nu propune nimic", () => {
    expect(suggestPageSlug("!!!")).toBe("");
  });
});
