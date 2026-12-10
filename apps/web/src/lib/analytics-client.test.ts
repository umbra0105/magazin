import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ga4Event, ga4LineItem } from "@ecom/shared/ga4";
import {
  cartChangeItem,
  cartChanges,
  cartEvent,
  clearAnalyticsCookies,
  registerPublicItems,
  sendEvent,
  sendPageView,
  sendPurchaseOnce,
  type CartLineSnapshot,
} from "./analytics-client";

/**
 * Faza 17d, stratul de browser al măsurării, cu un `window` și un `document` simulate (fără rețea, fără Google): se verifică ce ar
 * fi trimis. Fără acord pentru «analitice», pe o pagină nemăsurată sau cu un acord retras: NIMIC nu intră în `dataLayer`.
 */
interface FakeEnv {
  dataLayer: unknown[];
  cookies: string[];
  cookieWrites: string[];
  setPath: (path: string) => void;
  setConsent: (value: string | null) => void;
}

function stubBrowser(path = "/produs/pompa"): FakeEnv {
  let pathname = path;
  let consent: string | null = null;
  let extra = "";
  const cookieWrites: string[] = [];
  const memory = () => {
    const data = new Map<string, string>();
    return {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
    };
  };
  const dataLayer: unknown[] = [];
  const window = {
    get location() {
      return {
        origin: "https://magazin.test",
        hostname: "www.magazin.test",
        pathname,
        search: "?q=ion@exemplu.test",
      };
    },
    dataLayer,
    sessionStorage: memory(),
    localStorage: memory(),
  };
  const document = {
    title: "Pompă",
    get cookie() {
      return [consent ? `ecom_consent=${consent}` : "", extra].filter(Boolean).join("; ");
    },
    set cookie(value: string) {
      cookieWrites.push(value);
    },
  };
  vi.stubGlobal("window", window);
  vi.stubGlobal("document", document);
  return {
    dataLayer,
    cookies: [],
    cookieWrites,
    setPath: (p) => void (pathname = p),
    setConsent: (v) => void (consent = v),
    // cookie-urile Google prezente în browser
    ...{ setExtra: (v: string) => void (extra = v) },
  } as FakeEnv;
}

const view = ga4Event("view_item", {
  currency: "RON",
  valueMinor: 19_900,
  items: [
    ga4LineItem({
      sku: "S-1",
      title: "Pompă",
      variantLabel: null,
      brand: null,
      category: null,
      basis: "unit",
      unitSymbol: "buc",
      unitDecimals: 0,
      quantityTicks: "10000",
      unitPriceMinor: 19_900,
      lineTotalMinor: 19_900,
    }),
  ],
});
const lastEvent = (env: FakeEnv) => Array.from(env.dataLayer.at(-1) as ArrayLike<unknown>);

beforeEach(() => void vi.unstubAllGlobals());
afterEach(() => void vi.unstubAllGlobals());

describe("fără acord nu pleacă nimic", () => {
  it.each([null, "v1.a0.m0", "v1.a0.m1", "stricat"])(
    "cookie de acord «%s»: niciun eveniment, niciun page_view",
    (consent) => {
      const env = stubBrowser();
      env.setConsent(consent);
      expect(sendEvent(view)).toBe(false);
      expect(sendPageView()).toBe(false);
      expect(env.dataLayer).toEqual([]);
    },
  );

  it("acordul retras după ce fusese dat: următoarea trimitere nu mai pleacă", () => {
    const env = stubBrowser();
    env.setConsent("v1.a1.m0");
    expect(sendEvent(view)).toBe(true);
    env.setConsent("v1.a0.m0");
    expect(sendEvent(view)).toBe(false);
    expect(env.dataLayer).toHaveLength(1);
  });
});

describe("cu acord: evenimentul pleacă fără date personale", () => {
  it("«view_item» pleacă cu adresa curată (fără interogare), fără identificatori", () => {
    const env = stubBrowser("/produs/pompa");
    env.setConsent("v1.a1.m0");
    expect(sendEvent(view)).toBe(true);
    const [command, name, params] = lastEvent(env) as [string, string, Record<string, unknown>];
    expect(command).toBe("event");
    expect(name).toBe("view_item");
    expect(params["page_location"]).toBe("https://magazin.test/produs/pompa");
    const text = JSON.stringify(params);
    expect(text).not.toContain("exemplu.test");
    expect(text).not.toMatch(/user_id|email|coupon/i);
  });

  it("page_view: adresa curată și titlul", () => {
    const env = stubBrowser("/cautare");
    env.setConsent("v1.a1.m1");
    expect(sendPageView()).toBe(true);
    expect(lastEvent(env)).toEqual([
      "event",
      "page_view",
      { page_location: "https://magazin.test/cautare", page_path: "/cautare", page_title: "Pompă" },
    ]);
  });

  it.each([
    "/admin/produse/abc",
    "/cont/comenzi/ord_1",
    "/comanda/plateste/jeton-secret",
    "/dezabonare-newsletter/jeton",
  ])("pe %s nu pleacă nimic, chiar cu acord", (path) => {
    const env = stubBrowser(path);
    env.setConsent("v1.a1.m1");
    expect(sendEvent(view)).toBe(false);
    expect(sendPageView()).toBe(false);
    expect(env.dataLayer).toEqual([]);
  });
});

describe("purchase o singură dată", () => {
  const purchase = ga4Event("purchase", {
    currency: "RON",
    valueMinor: 21_500,
    items: view.params["items"] as never,
    purchase: { transactionId: "T-1042", taxMinor: 3_731, shippingMinor: 1_500 },
  });

  it("evenimentul pleacă cu valoarea pregătită pe server, neschimbată de browser", () => {
    const env = stubBrowser("/comanda/confirmare");
    env.setConsent("v1.a1.m0");
    expect(sendPurchaseOnce(purchase)).toBe(true);
    const params = lastEvent(env)[2] as Record<string, unknown>;
    expect(params["value"]).toBe(215);
    expect(params["tax"]).toBe(37.31);
    expect(params["shipping"]).toBe(15);
    expect(params["transaction_id"]).toBe("T-1042");
  });

  it("a doua trimitere (reîncărcarea paginii, altă filă) nu mai pleacă", () => {
    const env = stubBrowser("/comanda/confirmare");
    env.setConsent("v1.a1.m0");
    expect(sendPurchaseOnce(purchase)).toBe(true);
    expect(sendPurchaseOnce(purchase)).toBe(false);
    expect(env.dataLayer).toHaveLength(1);
  });

  it("fără acord nu se trimite și nici nu se marchează: după acord, comanda pleacă", () => {
    const env = stubBrowser("/comanda/confirmare");
    expect(sendPurchaseOnce(purchase)).toBe(false);
    env.setConsent("v1.a1.m0");
    expect(sendPurchaseOnce(purchase)).toBe(true);
    expect(env.dataLayer).toHaveLength(1);
  });

  it("un eveniment fără transaction_id nu se trimite ca purchase", () => {
    const env = stubBrowser("/comanda/confirmare");
    env.setConsent("v1.a1.m0");
    expect(sendPurchaseOnce({ name: "purchase", params: { currency: "RON" } })).toBe(false);
  });
});

describe("modificările coșului → evenimente, cu prețul PUBLIC al produsului", () => {
  const line = (over: Partial<CartLineSnapshot> = {}): CartLineSnapshot => ({
    variantId: "v1",
    sku: "S-1",
    title: "Pompă",
    variantLabel: null,
    quantityTicks: "10000",
    ...over,
  });

  it("adăugat, mărit, scăzut, scos: pe variantă, cu cantități exacte", () => {
    const changes = cartChanges(
      [
        line({ quantityTicks: "10000" }),
        line({ variantId: "v2", sku: "S-2", quantityTicks: "30000" }),
      ],
      [
        line({ quantityTicks: "30000" }),
        line({ variantId: "v3", sku: "S-3", quantityTicks: "10000" }),
        line({ variantId: "v2", sku: "S-2", quantityTicks: "10000" }),
      ],
    );
    expect(changes.added.map((c) => [c.line.variantId, c.deltaTicks])).toEqual([
      ["v1", "20000"],
      ["v3", "10000"],
    ]);
    expect(changes.removed.map((c) => [c.line.variantId, c.deltaTicks])).toEqual([["v2", "20000"]]);
  });

  it("coș identic sau gol → niciun eveniment", () => {
    expect(cartChanges([line()], [line()])).toEqual({ added: [], removed: [] });
    expect(cartChanges([], [])).toEqual({ added: [], removed: [] });
  });

  it("prețul din pagină (public) intră în articol; un produs necunoscut iese fără preț; unitățile de măsură fără preț", () => {
    registerPublicItems([
      { sku: "S-1", brand: "Marca", category: "Pompe", pieceUnitPriceMinor: 19_900 },
      { sku: "S-ML", brand: null, category: null, pieceUnitPriceMinor: null },
    ]);
    const known = cartChangeItem({ line: line(), deltaTicks: "20000" });
    expect(known).toMatchObject({
      item_id: "S-1",
      item_brand: "Marca",
      item_category: "Pompe",
      price: 199,
      quantity: 2,
    });
    const unknown = cartChangeItem({ line: line({ sku: "S-?" }), deltaTicks: "10000" });
    expect(unknown).not.toHaveProperty("price");
    const measure = cartChangeItem({ line: line({ sku: "S-ML" }), deltaTicks: "25000" });
    expect(measure).not.toHaveProperty("price");
    expect(measure.quantity).toBe(1);
  });

  it("evenimentul de coș nu are valoare calculată în browser", () => {
    const event = cartEvent("add_to_cart", "RON", [{ line: line(), deltaTicks: "20000" }]);
    expect(event.params).not.toHaveProperty("value");
    expect(event.name).toBe("add_to_cart");
  });
});

describe("clearAnalyticsCookies: ștergerea cookie-urilor Google (doar a lor)", () => {
  it("expiră _ga și _ga_<proprietate> pe gazdă și pe domeniile părinte; nu atinge cookie-urile magazinului", () => {
    const env = stubBrowser();
    (env as unknown as { setExtra: (v: string) => void }).setExtra(
      "ecom_cart=abc; _ga=GA1.1.1.1; _ga_ABC123DEF4=GS1.1.1.1",
    );
    clearAnalyticsCookies();
    expect(env.cookieWrites.length).toBeGreaterThan(0);
    for (const write of env.cookieWrites) {
      expect(write).toMatch(/Max-Age=0/);
      expect(write).not.toContain("ecom_cart");
    }
    const names = new Set(env.cookieWrites.map((w) => w.split("=")[0]));
    expect(names).toEqual(new Set(["_ga", "_ga_ABC123DEF4"]));
    expect(env.cookieWrites.some((w) => w.includes("Domain=magazin.test"))).toBe(true);
  });
});
