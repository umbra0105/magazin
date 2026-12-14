import { describe, expect, it, vi } from "vitest";
import { isSensitiveHref, navigateTo } from "./sensitive-path";

describe("adresele care se încarcă din nou (nu prin navigare de client)", () => {
  it("coș, finalizare, plată, cont, autentificare, admin și API", () => {
    for (const href of [
      "/cos",
      "/checkout",
      "/comanda/confirmare",
      "/comanda/plata/abc",
      "/oferta/jeton",
      "/cont",
      "/cont/comenzi/1",
      "/autentificare?next=%2Fcos",
      "/inregistrare",
      "/recuperare-parola",
      "/resetare-parola#token",
      "/verificare-email",
      "/admin",
      "/api/account/export",
      "/plata-demo/x",
      "/descarca/1",
      "https://magazin.example.test/cos",
      { pathname: "/cont/recenzii", query: { rezultat: "noua" } },
    ]) {
      expect(isSensitiveHref(href), JSON.stringify(href)).toBe(true);
    }
  });

  it("paginile de catalog și de conținut navighează ca până acum", () => {
    for (const href of [
      "/",
      "/produs/pompa",
      "/categorie/pompe",
      "/brand/x",
      "/blog",
      "/magazin",
      "/contact",
      "/despre-noi",
      "/cosmetice",
      "/contul-meu-despre",
      "?pagina=2",
      "#recenzii",
      "",
      { query: { pagina: "2" } },
    ]) {
      expect(isSensitiveHref(href), JSON.stringify(href)).toBe(false);
    }
  });

  it("navigarea programatică: încărcare completă spre o adresă sensibilă, router în rest", () => {
    const router = { push: vi.fn(), replace: vi.fn() };
    const location = { assign: vi.fn(), replace: vi.fn() };
    vi.stubGlobal("window", { location });
    try {
      expect(navigateTo(router, "/cont")).toBe(true);
      expect(navigateTo(router, "/autentificare", { replace: true })).toBe(true);
      expect(navigateTo(router, "/produs/pompa")).toBe(false);
      expect(navigateTo(router, "/categorie/x", { replace: true })).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
    expect(location.assign).toHaveBeenCalledExactlyOnceWith("/cont");
    expect(location.replace).toHaveBeenCalledExactlyOnceWith("/autentificare");
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/produs/pompa");
    expect(router.replace).toHaveBeenCalledExactlyOnceWith("/categorie/x");
  });
});
