import { describe, expect, it } from "vitest";
import {
  DISCOUNT_ALPHABET,
  DISCOUNT_RANDOM_LENGTH,
  generateDiscountCode,
  normalizeDiscountCode,
  parseDiscountPrefix,
} from "./discount-codes";

describe("codul scris de om", () => {
  it.each([
    ["vara10", "VARA10"],
    ["  Vara-10  ", "VARA-10"],
    ["vara 10", "VARA10"],
    ["ABC", "ABC"],
  ])("«%s» devine «%s»", (raw, code) => {
    expect(normalizeDiscountCode(raw)).toBe(code);
  });

  it.each(["", "ab", "-vara", "vară10", "a".repeat(41), "x".repeat(200), "a_b_c", null, 12, {}])(
    "%j nu poate fi un cod",
    (raw) => {
      expect(normalizeDiscountCode(raw)).toBeNull();
    },
  );
});

describe("codul generat", () => {
  it("are partea aleatoare de cel puțin 10 caractere, din alfabetul fără caractere ambigue", () => {
    expect(DISCOUNT_RANDOM_LENGTH).toBeGreaterThanOrEqual(10);
    for (const ambiguous of ["0", "O", "1", "I"])
      expect(DISCOUNT_ALPHABET).not.toContain(ambiguous);
    for (let i = 0; i < 200; i += 1) {
      const code = generateDiscountCode("");
      expect(code).toHaveLength(DISCOUNT_RANDOM_LENGTH);
      expect([...code].every((c) => DISCOUNT_ALPHABET.includes(c))).toBe(true);
      expect(normalizeDiscountCode(code)).toBe(code);
    }
  });

  it("pune prefixul în față, cu liniuță", () => {
    expect(generateDiscountCode("VARA", () => 0)).toBe(
      `VARA-${DISCOUNT_ALPHABET[0]!.repeat(DISCOUNT_RANDOM_LENGTH)}`,
    );
  });

  it("alege fiecare caracter din tot alfabetul", () => {
    const asked: [number, number][] = [];
    generateDiscountCode("", (min, max) => {
      asked.push([min, max]);
      return min;
    });
    expect(asked).toHaveLength(DISCOUNT_RANDOM_LENGTH);
    expect(asked.every(([min, max]) => min === 0 && max === DISCOUNT_ALPHABET.length)).toBe(true);
  });

  it("nu se repetă în mod obișnuit", () => {
    const codes = new Set(Array.from({ length: 2_000 }, () => generateDiscountCode("")));
    expect(codes.size).toBe(2_000);
  });
});

describe("prefixul lotului", () => {
  it("gol sau litere și cifre, cel mult 20", () => {
    expect(parseDiscountPrefix("")).toBe("");
    expect(parseDiscountPrefix(" vara ")).toBe("VARA");
    expect(parseDiscountPrefix("a".repeat(20))).toBe("A".repeat(20));
    expect(parseDiscountPrefix("a".repeat(21))).toBeNull();
    expect(parseDiscountPrefix("vară")).toBeNull();
    expect(parseDiscountPrefix("a-b")).toBeNull();
  });
});
