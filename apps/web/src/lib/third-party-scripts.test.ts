import { describe, expect, it } from "vitest";
import { ACCEPT_ALL, REFUSE_ALL } from "./consent";
import {
  THIRD_PARTY_SCRIPTS,
  activeScripts,
  allowedScripts,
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
