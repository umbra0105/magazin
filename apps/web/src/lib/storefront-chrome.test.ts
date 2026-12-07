import { containerWidthOf } from "@ecom/core";
import { describe, expect, it } from "vitest";
import {
  headerSlots,
  telHref,
  STOREFRONT_READINESS,
  withLegalLinks,
  publishedLegalHref,
} from "./storefront-chrome-rules";

describe("headerSlots: elementele din header care aparțin fazelor viitoare", () => {
  it("căutarea (Faza 7) și coșul (Faza 8) sunt active; favoritele ascunse fără steag", () => {
    expect(headerSlots({ wishlistFlag: false, readiness: STOREFRONT_READINESS })).toEqual({
      search: "active",
      cart: "active",
      wishlist: "hidden",
    });
  });

  it("starea oficială de azi: căutarea, coșul și favoritele (Faza 14, în spatele flag-ului) sunt gata", () => {
    expect(STOREFRONT_READINESS).toEqual({ search: true, cart: true, wishlist: true });
  });

  it("când faza e gata, elementul devine activ", () => {
    expect(
      headerSlots({
        wishlistFlag: false,
        readiness: { search: true, cart: true, wishlist: true },
      }),
    ).toEqual({ search: "active", cart: "active", wishlist: "hidden" });
  });

  it("favoritele: ascunse fără steag; cu steag dar fără funcție, dezactivate; cu ambele, active", () => {
    const base = { search: false, cart: false };
    expect(
      headerSlots({ wishlistFlag: false, readiness: { ...base, wishlist: true } }).wishlist,
    ).toBe("hidden");
    expect(
      headerSlots({ wishlistFlag: true, readiness: { ...base, wishlist: false } }).wishlist,
    ).toBe("disabled");
    expect(
      headerSlots({ wishlistFlag: true, readiness: { ...base, wishlist: true } }).wishlist,
    ).toBe("active");
  });
});

describe("containerWidthOf", () => {
  it("acceptă doar lg, xl, 2xl; orice altceva cade pe xl", () => {
    expect(containerWidthOf("lg")).toBe("lg");
    expect(containerWidthOf("xl")).toBe("xl");
    expect(containerWidthOf("2xl")).toBe("2xl");
    for (const bad of ["", "full", "XL", "72rem", 'x" onload="1', undefined as unknown as string]) {
      expect(containerWidthOf(bad), String(bad)).toBe("xl");
    }
  });
});

describe("telHref", () => {
  it("păstrează doar plusul de la început și cifrele", () => {
    expect(telHref("0700 000 000")).toBe("tel:0700000000");
    expect(telHref("+40 (700) 000-000")).toBe("tel:+40700000000");
  });

  it("nu produce legătură din text care nu e telefon (prea scurt sau fără cifre)", () => {
    for (const bad of ["", "   ", "abc", "12", "javascript:alert(1)"]) {
      expect(telHref(bad), bad).toBeNull();
    }
  });
});

describe("legăturile legale din subsol (Faza 16d)", () => {
  const link = (href: string, label = href) => ({
    id: `m-${href}`,
    label,
    href,
    external: false,
    openInNewTab: false,
    children: [],
  });

  it("fără pagini publicate, meniul rămâne exact cum e", () => {
    const menu = [link("/termeni-si-conditii", "Termeni")];
    expect(withLegalLinks(menu, [])).toEqual(menu);
  });

  it("adaugă după meniu doar paginile publicate, cu titlul lor", () => {
    const result = withLegalLinks(
      [link("/livrare-si-plata")],
      [
        { kind: "cookies", title: "Cookie-uri" },
        { kind: "anpc", title: "ANPC" },
      ],
    );
    expect(result.map((item) => [item.href, item.label])).toEqual([
      ["/livrare-si-plata", "/livrare-si-plata"],
      ["/politica-cookie-uri", "Cookie-uri"],
      ["/anpc-sal-sol", "ANPC"],
    ]);
  });

  it("nu dublează o pagină pe care meniul o leagă deja, nici cu «/» la capăt, nici ca subelement", () => {
    const menu = [
      link("/termeni-si-conditii/", "Termenii noștri"),
      { ...link("/despre-noi"), children: [link("/politica-de-confidentialitate", "Date")] },
    ];
    const result = withLegalLinks(menu, [
      { kind: "terms", title: "Termeni" },
      { kind: "privacy", title: "Confidențialitate" },
    ]);
    expect(result).toEqual(menu);
  });
});

describe("adresa unei pagini legale, doar când e publicată (Faza 16d)", () => {
  const published = [{ kind: "terms" as const }, { kind: "cookies" as const }];

  it("există doar pentru ce e publicat", () => {
    expect(publishedLegalHref(published, "cookies")).toBe("/politica-cookie-uri");
    expect(publishedLegalHref(published, "privacy")).toBeNull();
    expect(publishedLegalHref([], "cookies")).toBeNull();
  });
});
