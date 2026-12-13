import { describe, expect, it } from "vitest";
import { ACCEPT_ALL, REFUSE_ALL } from "./consent";
import {
  GA4_MEASUREMENT_ID,
  THIRD_PARTY_SCRIPTS,
  activeScripts,
  allowedScripts,
  googleAnalyticsScripts,
  planScripts,
  type ThirdPartyScriptDefinition,
} from "./third-party-scripts";

/** Poarta scripturilor altor firme (Faza 16d): ce e activ după setări și ce are voie după alegerea vizitatorului. */
const definition = (
  id: string,
  category: "analytics" | "marketing",
  on = true,
): ThirdPartyScriptDefinition => ({
  id,
  category,
  src: `https://scripturi.example.invalid/${id}.js`,
  isEnabled: async () => on,
});

describe("scripturile altor firme", () => {
  it("în această fază registrul e gol: nu pornește nimic de la altă firmă", () => {
    expect(THIRD_PARTY_SCRIPTS).toEqual([]);
  });

  it("activ înseamnă pornit din setări; spre browser nu pleacă condiția", async () => {
    const active = await activeScripts(
      [definition("a", "analytics"), definition("b", "marketing", false)],
      {} as never,
    );
    expect(active).toEqual([
      { id: "a", category: "analytics", src: "https://scripturi.example.invalid/a.js" },
    ]);
  });

  it("fără alegere sau cu refuz nu are voie niciunul; cu acord, doar categoria acceptată", () => {
    const scripts = [definition("a", "analytics"), definition("b", "marketing")];
    const ids = (choices: Parameters<typeof allowedScripts>[1]) =>
      allowedScripts(scripts, choices).map((script) => script.id);
    expect(ids(null)).toEqual([]);
    expect(ids(REFUSE_ALL)).toEqual([]);
    expect(ids({ analytics: true, marketing: false })).toEqual(["a"]);
    expect(ids({ analytics: false, marketing: true })).toEqual(["b"]);
    expect(ids(ACCEPT_ALL)).toEqual(["a", "b"]);
  });
});

describe("planScripts: ce pornește și ce trebuie oprit", () => {
  const scripts = [definition("a", "analytics"), definition("b", "marketing")];
  const plan = (started: string[], choices: Parameters<typeof planScripts>[2]) => {
    const result = planScripts(scripts, new Set(started), choices);
    return { stop: result.stop, start: result.start.map((script) => script.id) };
  };

  it("fără acord nu pornește nimic și nu are ce opri", () => {
    expect(plan([], null)).toEqual({ stop: [], start: [] });
    expect(plan([], REFUSE_ALL)).toEqual({ stop: [], start: [] });
  });

  it("pornește o singură dată doar ce e acceptat", () => {
    expect(plan([], { analytics: true, marketing: false })).toEqual({ stop: [], start: ["a"] });
    expect(plan(["a"], ACCEPT_ALL)).toEqual({ stop: [], start: ["b"] });
    expect(plan(["a", "b"], ACCEPT_ALL)).toEqual({ stop: [], start: [] });
  });

  it("un script pornit al cărui acord e retras se oprește, iar atunci nu mai pornește nimic", () => {
    expect(plan(["a", "b"], { analytics: true, marketing: false })).toEqual({
      stop: ["b"],
      start: [],
    });
    expect(plan(["a"], REFUSE_ALL)).toEqual({ stop: ["a"], start: [] });
    expect(plan(["a"], null)).toEqual({ stop: ["a"], start: [] });
  });
});

describe("Google Analytics 4 (Faza 17d)", () => {
  const ID = "G-ABC123DEF4";

  it("două scripturi, în ordine: biblioteca, apoi configurarea; ambele în categoria «analytics» și marcate Google", () => {
    const scripts = googleAnalyticsScripts(ID);
    expect(scripts.map((script) => script.id)).toEqual(["ga4-library", "ga4-config"]);
    for (const script of scripts) {
      expect(script.category).toBe("analytics");
      expect(script.google).toBe(true);
    }
    expect(scripts[0]?.src).toBe(`https://www.googletagmanager.com/gtag/js?id=${ID}`);
    expect(scripts[1]?.code).toContain(JSON.stringify(ID));
  });

  it("registrul static rămâne gol: GA4 vine din setare, nu dintr-o intrare scrisă în cod", () => {
    expect(THIRD_PARTY_SCRIPTS).toEqual([]);
  });

  it("configurarea oprește tot ce identifică persoana: fără page_view automat, fără Signals, fără personalizarea reclamelor, fără user_id", () => {
    const code = googleAnalyticsScripts(ID)[1]?.code ?? "";
    expect(code).toContain("send_page_view:false");
    expect(code).toContain("allow_google_signals:false");
    expect(code).toContain("allow_ad_personalization_signals:false");
    expect(code).not.toMatch(/user_id|userId|email|cookie_domain/i);
  });

  it("fără ID sau cu un ID care nu are forma G-XXXXXXXXXX: niciun script", () => {
    for (const bad of [
      null,
      "",
      "G-",
      "g-abc123def4",
      "UA-12345-1",
      "G-ABC 123",
      'G-ABC123DEF4";alert(1)//',
      "G-ABC123DEF4&x=1",
    ]) {
      expect(googleAnalyticsScripts(bad), String(bad)).toEqual([]);
    }
    expect(GA4_MEASUREMENT_ID.test(ID)).toBe(true);
  });

  it("fără acord nu are voie niciunul; cu acordul «analitice» pornesc amândouă; cu doar «marketing» niciunul", () => {
    const scripts = googleAnalyticsScripts(ID);
    expect(allowedScripts(scripts, null)).toEqual([]);
    expect(allowedScripts(scripts, REFUSE_ALL)).toEqual([]);
    expect(allowedScripts(scripts, { analytics: false, marketing: true })).toEqual([]);
    expect(allowedScripts(scripts, { analytics: true, marketing: false }).map((s) => s.id)).toEqual(
      ["ga4-library", "ga4-config"],
    );
  });

  it("la retragerea acordului ambele se opresc (pagina se reîncarcă fără ele)", () => {
    const scripts = googleAnalyticsScripts(ID);
    const plan = planScripts(scripts, new Set(["ga4-library", "ga4-config"]), REFUSE_ALL);
    expect(plan.stop).toEqual(["ga4-library", "ga4-config"]);
    expect(plan.start).toEqual([]);
  });
});
