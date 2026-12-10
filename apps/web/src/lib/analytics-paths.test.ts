import { describe, expect, it } from "vitest";
import { COOKIE_REGISTRY } from "@ecom/shared";
import {
  analyticsCookieNames,
  markPurchaseSent,
  purchaseAlreadySent,
  trackedPath,
  type KeyValueStore,
} from "./analytics-paths";

/**
 * Faza 17d: ce adrese se măsoară, ce cookie-uri Google se curăță la retragerea acordului și dedublarea evenimentului `purchase`.
 * Funcții pure (fără browser).
 */
describe("trackedPath: doar paginile publice, fără adrese cu jetoane, fără administrare", () => {
  it.each([
    "/",
    "/magazin",
    "/produs/pompa-1",
    "/categorie/piscine/pompe",
    "/brand/marca",
    "/cos",
    "/checkout",
    "/comanda/confirmare",
    "/contact",
    "/blog/un-articol",
  ])("%s se măsoară, cu adresa curată", (path) => {
    expect(trackedPath(path)).toBe(path);
  });

  it.each([
    "/admin",
    "/admin/produse/abc",
    "/api/ceva",
    "/cont",
    "/cont/comenzi/ord_123",
    "/cont/produsele-mele/jeton-secret",
    "/comanda/plateste/jeton-secret",
    "/comanda/plata/pay_123",
    "/oferta/jeton-secret",
    "/dezabonare-newsletter/jeton-secret",
    "/dezabonare-recenzii/jeton-secret",
    "/confirmare-newsletter/jeton-secret",
    "/newsletter-rezultat",
    "/resetare-parola/jeton-secret",
    "/verificare-email/jeton-secret",
    "/descarca/jeton-secret",
    "/autentificare",
    "/inregistrare",
    "/recuperare-parola",
    "/plata-demo/x",
  ])("%s NU se măsoară", (path) => {
    expect(trackedPath(path)).toBeNull();
  });

  it("nu confundă prefixele de nume: /contact și /cont- sunt pagini diferite față de /cont", () => {
    expect(trackedPath("/contact")).toBe("/contact");
    expect(trackedPath("/contabilitate")).toBe("/contabilitate");
    expect(trackedPath("/cont/")).toBeNull();
  });

  it("scoate interogarea și fragmentul (căutarea, filtrele, jetoane în parametri)", () => {
    expect(trackedPath("/cautare?q=ion.popescu%40exemplu.test")).toBe("/cautare");
    expect(trackedPath("/magazin?marca=x&pagina=2#sus")).toBe("/magazin");
  });
});

describe("analyticsCookieNames: cookie-urile Google din registru, găsite într-un antet Cookie", () => {
  const header =
    "ecom_consent=v1.a0.m0; _ga=GA1.1.123.456; _ga_ABC123DEF4=GS1.1.1.1; ecom_cart=abc; _gat=1; __ga=1";

  it("exact _ga și _ga_<proprietate>; nimic din ce e al magazinului sau seamănă doar", () => {
    expect(analyticsCookieNames(header, COOKIE_REGISTRY)).toEqual(["_ga", "_ga_ABC123DEF4"]);
  });

  it("fără cookie-uri sau cu antet gol: nimic", () => {
    expect(analyticsCookieNames("", COOKIE_REGISTRY)).toEqual([]);
    expect(analyticsCookieNames("ecom_cart=abc", COOKIE_REGISTRY)).toEqual([]);
  });

  it("numele vin din registru: fără intrare în registru nu se șterge nimic", () => {
    expect(analyticsCookieNames(header, [])).toEqual([]);
  });
});

function memoryStore(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => void data.set(key, value),
  };
}

describe("purchase o singură dată pe comandă", () => {
  it("prima dată nu a fost trimis; după marcare, nici în aceeași filă, nici în alta (alt depozit comun)", () => {
    const session = memoryStore();
    const shared = memoryStore();
    expect(purchaseAlreadySent([session, shared], "T-1042")).toBe(false);
    markPurchaseSent([session, shared], "T-1042");
    expect(purchaseAlreadySent([session, shared], "T-1042")).toBe(true);
    // o filă nouă: depozitul ei de sesiune e gol, dar cel comun ține minte
    expect(purchaseAlreadySent([memoryStore(), shared], "T-1042")).toBe(true);
  });

  it("alt număr de comandă se trimite; cele trimise rămân marcate", () => {
    const store = memoryStore();
    markPurchaseSent([store], "T-1");
    expect(purchaseAlreadySent([store], "T-2")).toBe(false);
    markPurchaseSent([store], "T-2");
    expect(purchaseAlreadySent([store], "T-1")).toBe(true);
    expect(purchaseAlreadySent([store], "T-2")).toBe(true);
  });

  it("lista ține minte doar ultimele 50 de comenzi (depozitul nu crește la nesfârșit)", () => {
    const store = memoryStore();
    for (let i = 0; i < 60; i += 1) markPurchaseSent([store], `T-${i}`);
    expect(purchaseAlreadySent([store], "T-59")).toBe(true);
    expect(purchaseAlreadySent([store], "T-5")).toBe(false);
  });

  it("un depozit stricat sau indisponibil nu aruncă și nu blochează: se consideră netrimis, iar marcarea se încearcă pe celălalt", () => {
    const broken: KeyValueStore = {
      getItem: () => {
        throw new Error("blocat");
      },
      setItem: () => {
        throw new Error("blocat");
      },
    };
    const ok = memoryStore();
    expect(purchaseAlreadySent([broken], "T-1")).toBe(false);
    expect(() => markPurchaseSent([broken, ok], "T-1")).not.toThrow();
    expect(purchaseAlreadySent([broken, ok], "T-1")).toBe(true);
  });

  it("conținut corupt în depozit: tratat ca gol", () => {
    const store = memoryStore();
    store.data.set("ecom:ga4:purchases", "{nu-e-json");
    expect(purchaseAlreadySent([store], "T-1")).toBe(false);
    markPurchaseSent([store], "T-1");
    expect(purchaseAlreadySent([store], "T-1")).toBe(true);
  });
});
