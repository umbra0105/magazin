import { describe, expect, it } from "vitest";
import {
  classifyUpdate,
  compareSemver,
  isValidSemver,
  parseSemver,
  satisfiesCoreRange,
} from "./semver";

describe("parseSemver", () => {
  it("citește major.minor.patch, cu pre-lansare și build", () => {
    expect(parseSemver("1.2.3")).toEqual({ major: 1n, minor: 2n, patch: 3n, pre: [], build: "" });
    expect(parseSemver("0.1.0-rc.1+abc.5")).toEqual({
      major: 0n,
      minor: 1n,
      patch: 0n,
      pre: ["rc", "1"],
      build: "abc.5",
    });
  });

  it.each([
    "",
    "1",
    "1.2",
    "1.2.3.4",
    "v1.2.3",
    "01.2.3",
    "1.02.3",
    "1.2.03",
    "1.2.-3",
    "1.2.3-",
    "1.2.3-01",
    "1.2.3-a..b",
    "1.2.3+",
    " 1.2.3",
    "1.2.3 ",
    "a.b.c",
    "1.2.3-rc_1",
  ])("refuză «%s»", (value) => {
    expect(parseSemver(value)).toBeNull();
    expect(isValidSemver(value)).toBe(false);
  });

  it("refuză ce nu e text", () => {
    expect(parseSemver(undefined as unknown as string)).toBeNull();
    expect(parseSemver(1 as unknown as string)).toBeNull();
  });

  it("acceptă cifre mari, fără să piardă precizia", () => {
    const big = "99999999999999999999.0.1";
    expect(parseSemver(big)?.major).toBe(99999999999999999999n);
    expect(compareSemver(big, "99999999999999999998.9.9")).toBe(1);
    expect(compareSemver("9007199254740993.0.0", "9007199254740992.0.0")).toBe(1);
  });
});

describe("compareSemver", () => {
  it("compară pe rând major, minor, patch, numeric (nu text)", () => {
    expect(compareSemver("1.0.0", "2.0.0")).toBe(-1);
    expect(compareSemver("1.10.0", "1.9.0")).toBe(1);
    expect(compareSemver("1.0.10", "1.0.9")).toBe(1);
    expect(compareSemver("1.2.3", "1.2.3")).toBe(0);
  });

  it("o pre-lansare e mai mică decât versiunea normală", () => {
    expect(compareSemver("1.0.0-rc.1", "1.0.0")).toBe(-1);
    expect(compareSemver("1.0.0", "1.0.0-rc.1")).toBe(1);
  });

  it("ordinea pre-lansărilor din specificație", () => {
    const ordered = [
      "1.0.0-alpha",
      "1.0.0-alpha.1",
      "1.0.0-alpha.beta",
      "1.0.0-beta",
      "1.0.0-beta.2",
      "1.0.0-beta.11",
      "1.0.0-rc.1",
      "1.0.0",
    ];
    for (let i = 0; i < ordered.length - 1; i += 1) {
      expect(compareSemver(ordered[i]!, ordered[i + 1]!), `${ordered[i]} < ${ordered[i + 1]}`).toBe(
        -1,
      );
      expect(compareSemver(ordered[i + 1]!, ordered[i]!)).toBe(1);
    }
  });

  it("build-ul nu contează", () => {
    expect(compareSemver("1.0.0+a", "1.0.0+b")).toBe(0);
  });

  it("o versiune invalidă aruncă, nu se compară tăcut", () => {
    expect(() => compareSemver("1.0", "1.0.0")).toThrow();
    expect(() => compareSemver("1.0.0", "x")).toThrow();
  });
});

describe("classifyUpdate", () => {
  it("recunoaște felul schimbării", () => {
    expect(classifyUpdate("0.1.0", "0.1.0")).toBe("same");
    expect(classifyUpdate("0.1.0", "0.1.1")).toBe("patch");
    expect(classifyUpdate("0.1.0", "0.2.0")).toBe("minor");
    expect(classifyUpdate("0.1.0", "0.2.5")).toBe("minor");
    expect(classifyUpdate("0.9.0", "1.0.0")).toBe("major");
    expect(classifyUpdate("1.4.2", "2.0.0")).toBe("major");
  });

  it("orice scădere e retrogradare, inclusiv către o pre-lansare a aceleiași versiuni", () => {
    expect(classifyUpdate("0.2.0", "0.1.9")).toBe("downgrade");
    expect(classifyUpdate("1.0.0", "1.0.0-rc.1")).toBe("downgrade");
    expect(classifyUpdate("2.0.0", "1.9.9")).toBe("downgrade");
  });

  it("o pre-lansare a unei versiuni mai noi cu același major e tot minor/patch după cifre", () => {
    expect(classifyUpdate("1.0.0", "1.1.0-rc.1")).toBe("minor");
    expect(classifyUpdate("1.0.0", "2.0.0-rc.1")).toBe("major");
  });

  it("versiunile invalide aruncă", () => {
    expect(() => classifyUpdate("x", "1.0.0")).toThrow();
    expect(() => classifyUpdate("1.0.0", "")).toThrow();
  });
});

describe("satisfiesCoreRange", () => {
  it("minimul e inclus, maximul e exclus", () => {
    expect(satisfiesCoreRange("0.1.0", { min: "0.1.0" })).toBe(true);
    expect(satisfiesCoreRange("0.0.9", { min: "0.1.0" })).toBe(false);
    expect(satisfiesCoreRange("0.5.0", { min: "0.1.0", max: "1.0.0" })).toBe(true);
    expect(satisfiesCoreRange("1.0.0", { min: "0.1.0", max: "1.0.0" })).toBe(false);
  });

  it("fără maxim, orice versiune peste minim e acceptată", () => {
    expect(satisfiesCoreRange("7.0.0", { min: "0.1.0" })).toBe(true);
  });

  it("un interval sau o versiune invalidă nu e compatibilă (nu aruncă)", () => {
    expect(satisfiesCoreRange("x", { min: "0.1.0" })).toBe(false);
    expect(satisfiesCoreRange("0.1.0", { min: "foo" })).toBe(false);
    expect(satisfiesCoreRange("0.1.0", { min: "0.1.0", max: "bar" })).toBe(false);
  });
});
