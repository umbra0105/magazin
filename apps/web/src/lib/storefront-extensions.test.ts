import { afterEach, describe, expect, it } from "vitest";
import {
  installExtensions,
  resetExtensionsForTests,
  type FilterRegistration,
} from "@ecom/extensions";
import { applyChromeFilters } from "./storefront-extensions";

afterEach(() => resetExtensionsForTests());

const REPORT = {
  mode: "active" as const,
  dir: "/x",
  loadedAt: "2026-12-17T10:00:00.000Z",
  coreVersion: "0.1.0",
  loaded: [],
  disabled: [],
  ui: { overrides: [], blocks: [] },
};

const chrome = () => ({
  storeName: "Magazin",
  tagline: "Totul pentru piscina ta",
  announcement: {
    text: "Transport gratuit",
    href: "/livrare",
    tone: "brand" as const,
    fallback: { text: "Salut", href: "", tone: "brand" as const },
  },
});

function install(filters: Pick<FilterRegistration, "extension" | "name" | "fn">[]) {
  installExtensions(REPORT, { events: [], filters });
}

describe("filtrele de prezentare ale cadrului vitrinei", () => {
  it("fără extensii întoarce exact același obiect (comportament identic)", () => {
    const value = chrome();
    expect(applyChromeFilters(value)).toBe(value);
  });

  it("schimbă doar textul sloganului și al anunțului (și al celui de rezervă); restul rămâne", () => {
    install([
      {
        extension: "a",
        name: "storefront.tagline",
        fn: (v) => ({ text: `${(v as { text: string }).text}!` }),
      },
      {
        extension: "a",
        name: "storefront.announcement",
        fn: (v) => ({ text: (v as { text: string }).text.toUpperCase() }),
      },
    ]);
    const result = applyChromeFilters(chrome());
    expect(result.tagline).toBe("Totul pentru piscina ta!");
    expect(result.announcement).toEqual({
      text: "TRANSPORT GRATUIT",
      href: "/livrare",
      tone: "brand",
      fallback: { text: "SALUT", href: "", tone: "brand" },
    });
    expect(result.storeName).toBe("Magazin");
  });

  it("un filtru stricat (HTML, eroare) lasă valoarea originală", () => {
    install([
      {
        extension: "bad",
        name: "storefront.tagline",
        fn: () => ({ text: "<img src=x onerror=alert(1)>" }),
      },
      {
        extension: "bad2",
        name: "storefront.announcement",
        fn: () => {
          throw new Error("x");
        },
      },
    ]);
    const result = applyChromeFilters(chrome());
    expect(result.tagline).toBe("Totul pentru piscina ta");
    expect(result.announcement?.text).toBe("Transport gratuit");
  });

  it("fără anunț, filtrul de anunț nu se apelează", () => {
    let called = false;
    install([
      {
        extension: "a",
        name: "storefront.announcement",
        fn: (v) => {
          called = true;
          return v;
        },
      },
    ]);
    const value = { ...chrome(), announcement: null };
    expect(applyChromeFilters(value).announcement).toBeNull();
    expect(called).toBe(false);
  });

  it("un slogan gol nu trece prin filtru (nu are ce prezenta)", () => {
    let called = false;
    install([
      {
        extension: "a",
        name: "storefront.tagline",
        fn: (v) => {
          called = true;
          return { text: "dat de extensie", ...(v as object) };
        },
      },
    ]);
    const value = { ...chrome(), tagline: "" };
    expect(applyChromeFilters(value).tagline).toBe("");
    expect(called).toBe(false);
  });
});
