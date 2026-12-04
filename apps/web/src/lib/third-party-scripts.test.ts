import { describe, expect, it } from "vitest";
import { ACCEPT_ALL, REFUSE_ALL } from "./consent";
import {
  THIRD_PARTY_SCRIPTS,
  activeScripts,
  allowedScripts,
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
