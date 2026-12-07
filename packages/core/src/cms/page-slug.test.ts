import { describe, expect, it } from "vitest";
import { CmsError } from "./errors";
import { assertPageSlug } from "./page-slug";

const codeOf = (slug: string): string => {
  try {
    assertPageSlug(slug);
    return "ok";
  } catch (error) {
    if (error instanceof CmsError) return error.code;
    throw error;
  }
};

describe("adresa unei pagini: forma", () => {
  it("acceptă litere mici, cifre și cratimă, între 1 și 80 de caractere; taie doar spațiile de la capete", () => {
    for (const ok of ["a", "9", "despre-noi", "ghid-2", "a".repeat(80)]) {
      expect(codeOf(ok), ok).toBe("ok");
    }
    expect(assertPageSlug("  despre-noi ")).toBe("despre-noi");
  });

  it("refuză majuscule, diacritice, spații, bară, punct, cratimă la capete, gol și peste 80", () => {
    for (const bad of [
      "",
      "  ",
      "Despre",
      "întrebări",
      "despre noi",
      "a/b",
      "a.b",
      "a_b",
      "-a",
      "a-",
      "-",
      "a".repeat(81),
      "%2e",
      "a\nb",
    ]) {
      expect(codeOf(bad), JSON.stringify(bad)).toBe("CMS_SLUG_INVALID");
    }
  });
});

describe("adresa unei pagini: lista rezervată", () => {
  it("refuză rutele magazinului și ale aplicației, cu mesaj în română", () => {
    for (const reserved of [
      "magazin",
      "cos",
      "checkout",
      "cont",
      "comanda",
      "produs",
      "categorie",
      "brand",
      "colectie",
      "cautare",
      "blog",
      "api",
      "admin",
      "autentificare",
      "inregistrare",
      "oferta",
      "media",
      "storage",
      "mentenanta",
      "termeni-si-conditii",
      "politica-de-confidentialitate",
      "politica-cookie-uri",
      "politica-de-retur",
      "drepturile-persoanei",
      "anpc-sal-sol",
      "home",
      "intrebari-frecvente",
      "contact",
    ]) {
      expect(codeOf(reserved), reserved).toBe("CMS_SLUG_RESERVED");
    }
    expect(() => assertPageSlug("cos")).toThrow(/«\/cos».*Alege altă adresă/);
  });

  it("lasă libere paginile de conținut planificate, care nu sunt rute în cod", () => {
    for (const free of ["despre-noi", "livrare-si-plata", "garantii", "gdpr", "anpc"]) {
      expect(codeOf(free), free).toBe("ok");
    }
  });
});
