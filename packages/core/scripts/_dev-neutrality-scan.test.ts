import { describe, expect, it } from "vitest";
import { findTermHits, formatHits, parseTerms } from "./_dev-neutrality-scan";

describe("căutarea termenilor personali (dev:neutrality)", () => {
  it("termenii: câte unul pe linie; goale și comentarii se ignoră", () => {
    expect(parseTerms("alfa\r\n\n  beta  \n# comentariu\n")).toEqual(["alfa", "beta"]);
  });

  it("raportează fișier, linie și numărul termenului, fără diferență de majuscule", () => {
    const hits = findTermHits(
      [
        { path: "a.ts", content: "nimic\nAici e TermenUnu și atât\n" },
        { path: "b.ts", content: "termenunu termendoi" },
      ],
      ["termenunu", "termendoi"],
    );
    expect(formatHits(hits)).toEqual(["a.ts:2 #1", "b.ts:1 #1", "b.ts:1 #2"]);
  });

  it("rezultatul nu conține niciodată termenul căutat", () => {
    const term = "cuvant-secret-de-cautat";
    const out = formatHits(
      findTermHits([{ path: "x.ts", content: `linie cu ${term}` }], [term]),
    ).join("\n");
    expect(out).toBe("x.ts:1 #1");
    expect(out).not.toContain(term);
  });

  it("fără termeni sau fără potriviri: niciun rând", () => {
    expect(findTermHits([{ path: "a.ts", content: "ceva" }], [])).toEqual([]);
    expect(findTermHits([{ path: "a.ts", content: "ceva" }], ["altceva"])).toEqual([]);
  });
});
