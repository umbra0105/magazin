import { describe, expect, it } from "vitest";
import { sectionHref } from "./section-links";

const anchors = new Set(["servicii", "oferta"]);

describe("legăturile spre secțiunile paginii de start", () => {
  it("o secțiune care există păstrează adresa; restul adreselor nu se ating", () => {
    expect(sectionHref("/#servicii", anchors)).toBe("/#servicii");
    expect(sectionHref("/magazin", anchors)).toBe("/magazin");
    expect(sectionHref("/contact#x", anchors)).toBe("/contact#x");
  });

  it("o secțiune ascunsă sau fără conținut nu primește legătură", () => {
    expect(sectionHref("/#lucrari", anchors)).toBeNull();
    expect(sectionHref("#lucrari", anchors)).toBeNull();
  });

  it("fără formularul de ofertă, legătura spre el duce la pagina de contact", () => {
    expect(sectionHref("/#oferta", new Set(["servicii"]))).toBe("/contact");
  });

  it("când secțiunile nu se cunosc, adresa rămâne", () => {
    expect(sectionHref("/#lucrari", undefined)).toBe("/#lucrari");
  });
});
