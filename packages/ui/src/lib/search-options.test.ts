import { describe, expect, it } from "vitest";
import { exactOption, filterOptions, type SearchOption } from "./search-options";

const options: SearchOption[] = [
  "Alba",
  "Arad",
  "Argeș",
  "Bacău",
  "Bihor",
  "București Sectorul 1",
  "București Sectorul 10",
  "Târgu Mureș",
  "Satu Mare",
  "Mare",
].map((label, i) => ({ value: String(i + 1), label }));

const labels = (query: string) => filterOptions(options, query).map((o) => o.label);

describe("căutarea într-o listă de opțiuni", () => {
  it("fără text dă toată lista, în ordinea ei", () => {
    expect(labels("")).toEqual(options.map((o) => o.label));
    expect(labels("   ")).toHaveLength(options.length);
  });

  it("nu ține cont de diacritice și de majuscule", () => {
    expect(labels("arges")).toEqual(["Argeș"]);
    expect(labels("TARGU MURES")).toEqual(["Târgu Mureș"]);
    // și cu sedilă în loc de virgulă
    expect(labels("Mureş")).toEqual(["Târgu Mureș"]);
  });

  it("pune întâi ce începe cu textul, apoi cuvintele care încep cu el, apoi restul", () => {
    expect(labels("mare")).toEqual(["Mare", "Satu Mare"]);
    expect(labels("a").slice(0, 3)).toEqual(["Alba", "Arad", "Argeș"]);
  });

  it("toate cuvintele tastate trebuie să apară", () => {
    expect(labels("sector 1")).toEqual(["București Sectorul 1", "București Sectorul 10"]);
    expect(labels("bucuresti 10")).toEqual(["București Sectorul 10"]);
    expect(labels("sector arad")).toEqual([]);
  });

  it("textul întreg al unei opțiuni o alege; o parte din el, nu", () => {
    expect(exactOption(options, "bacau")?.value).toBe("4");
    expect(exactOption(options, " Bucuresti  Sectorul 1 ")?.value).toBe("6");
    expect(exactOption(options, "bac")).toBeUndefined();
    expect(exactOption(options, "")).toBeUndefined();
  });
});
