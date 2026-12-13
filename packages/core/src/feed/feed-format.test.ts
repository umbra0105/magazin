import { describe, expect, it } from "vitest";
import {
  FEED_DESCRIPTION_MAX,
  FEED_TITLE_MAX,
  feedDescription,
  feedPrice,
  feedTitle,
  isValidGtin,
  salePriceWindow,
} from "./feed-format";

describe("feedPrice: bani întregi → «199.00 RON», fără float", () => {
  it.each([
    [19900, "199.00 RON"],
    [5, "0.05 RON"],
    [100, "1.00 RON"],
    [99, "0.99 RON"],
    [123456789, "1234567.89 RON"],
    [9_007_199_254_740_991, "90071992547409.91 RON"],
  ])("%i", (minor, expected) => {
    expect(feedPrice(minor, "RON")).toBe(expected);
  });

  it("moneda vine din setări, nu din cod", () => {
    expect(feedPrice(1999, "EUR")).toBe("19.99 EUR");
  });

  it("refuză sume negative, zecimale sau nefinite (nu se rotunjește în tăcere)", () => {
    expect(() => feedPrice(-1, "RON")).toThrow();
    expect(() => feedPrice(10.5, "RON")).toThrow();
    expect(() => feedPrice(Number.NaN, "RON")).toThrow();
    expect(() => feedPrice(Number.POSITIVE_INFINITY, "RON")).toThrow();
  });
});

describe("feedTitle", () => {
  it("produsul fără variante: titlul; cu variante: titlul și valorile opțiunilor", () => {
    expect(feedTitle("Pompă de căldură", "")).toBe("Pompă de căldură");
    expect(feedTitle("Pompă de căldură", "12 kW · Alb")).toBe("Pompă de căldură - 12 kW · Alb");
  });

  it("taie la limita Google fără să rupă un emoji (pereche de surogați)", () => {
    const long = `${"a".repeat(FEED_TITLE_MAX - 1)}😀 și mai mult`;
    const cut = feedTitle(long, "");
    expect([...cut].length).toBeLessThanOrEqual(FEED_TITLE_MAX);
    expect(cut).not.toMatch(/[\uD800-\uDBFF]$/);
  });

  it("spațiile multiple și rândurile noi devin un singur spațiu", () => {
    expect(feedTitle("  Filtru \n  nisip\t 400 ", "")).toBe("Filtru nisip 400");
  });
});

describe("feedDescription: text simplu, cel mult 5000 de caractere", () => {
  it("etichetele dispar; paragrafele rămân separate", () => {
    const text = feedDescription(
      "<p>Prima <b>idee</b></p><p>A doua</p><script>alert(1)</script>",
      "T",
    );
    expect(text).toContain("Prima idee");
    expect(text).toContain("A doua");
    expect(text).not.toMatch(/[<>]|alert/);
  });

  it("lipsește sau e goală: se folosește titlul", () => {
    expect(feedDescription(null, "Titlu produs")).toBe("Titlu produs");
    expect(feedDescription("", "Titlu produs")).toBe("Titlu produs");
    expect(feedDescription("<p> </p>", "Titlu produs")).toBe("Titlu produs");
  });

  it("nu depășește limita, nici cu emoji la capăt", () => {
    const text = feedDescription(`<p>${"😀".repeat(6000)}</p>`, "T");
    expect([...text].length).toBeLessThanOrEqual(FEED_DESCRIPTION_MAX);
    expect(text).not.toMatch(/[\uD800-\uDBFF]$/);
  });
});

describe("isValidGtin: 8, 12, 13 sau 14 cifre cu cifra de control corectă", () => {
  it.each(["4006381333931", "96385074", "036000291452", "00012345678905"])("%s e valid", (gtin) => {
    expect(isValidGtin(gtin)).toBe(true);
  });

  it.each(["", "123", "4006381333932", "ABCDEFGHIJKLM", "4006381 33931", "123456789012345"])(
    "«%s» nu e valid",
    (gtin) => {
      expect(isValidGtin(gtin)).toBe(false);
    },
  );
});

describe("salePriceWindow: fereastra promoției în format Google", () => {
  it("ambele capete: două date ISO 8601 separate prin «/»", () => {
    const start = new Date("2031-01-02T03:04:05Z");
    const end = new Date("2031-01-09T23:59:00Z");
    expect(salePriceWindow(start, end)).toBe("2031-01-02T03:04:05Z/2031-01-09T23:59:00Z");
  });

  it("un capăt lipsă: fără fereastră (Google cere ambele)", () => {
    expect(salePriceWindow(new Date(), null)).toBeNull();
    expect(salePriceWindow(null, new Date())).toBeNull();
    expect(salePriceWindow(null, null)).toBeNull();
  });
});
