import { describe, expect, it } from "vitest";
import {
  containsLink,
  initialDisplayName,
  normalizeReviewText,
  reviewTextLength,
} from "./review-text";

const body = { multiline: true, maxLength: 2000 } as const;
const line = { multiline: false, maxLength: 100 } as const;

describe("normalizeReviewText", () => {
  it("elimină caracterele de control și pe cele invizibile", () => {
    const dirty = ["a", "b", "c", "d", "e"].join("");
    const withControl = `a${String.fromCodePoint(0)}b${String.fromCodePoint(7)}c${String.fromCodePoint(0x200b)}d${String.fromCodePoint(0x202e)}e`;
    expect(withControl).not.toBe(dirty);
    expect(normalizeReviewText(withControl, body)).toBe("abcde");
  });

  it("păstrează rândurile noi, dar nu mai mult de un rând gol", () => {
    expect(normalizeReviewText("unu\r\ndoi\n\n\n\n\ntrei", body)).toBe("unu\ndoi\n\ntrei");
  });

  it("normalizează spațiile din rând și taie marginile", () => {
    expect(normalizeReviewText("  bună   ziua \t lume  \n  rând  ", body)).toBe(
      "bună ziua lume\nrând",
    );
  });

  it("un titlu devine o singură linie", () => {
    expect(normalizeReviewText("Foarte\n bună\t pompa", line)).toBe("Foarte bună pompa");
  });

  it("taie la limită pe puncte de cod, fără să rupă o emoticoană", () => {
    const text = normalizeReviewText("a😀".repeat(60), { multiline: false, maxLength: 5 });
    expect(Array.from(text)).toHaveLength(5);
    expect(reviewTextLength(text)).toBe(5);
    expect(text).toBe("a😀a😀a");
  });

  it("nu interpretează HTML: etichetele rămân text", () => {
    const sentinel = `<script>alert(1)</script><img src=x onerror=alert(2)> javascript:alert(3)`;
    expect(normalizeReviewText(sentinel, body)).toBe(sentinel);
  });

  it("ce nu e șir sau rămâne gol devine șir gol", () => {
    expect(normalizeReviewText(undefined, body)).toBe("");
    expect(normalizeReviewText(42, body)).toBe("");
    expect(normalizeReviewText(` ${String.fromCodePoint(0x200b)}\n `, body)).toBe("");
  });
});

describe("containsLink", () => {
  it.each(["vezi https://exemplu.ro", "www.exemplu.ro", "magazin.ro e mai ieftin", "HTTP://X.Y"])(
    "%s",
    (text) => expect(containsLink(text)).toBe(true),
  );
  it.each(["Merge foarte bine.", "Am plătit 1.500 lei", "pompa de 2.5 kW"])("%s", (text) =>
    expect(containsLink(text)).toBe(false),
  );
});

describe("initialDisplayName", () => {
  it.each([
    ["Maria Popescu", "Maria P."],
    ["  ion   vasile   ionescu ", "ion I."],
    ["Ștefan Țurcanu", "Ștefan Ț."],
    ["Andreea", "Andreea"],
    ["", null],
    ["   ", null],
  ])("%j → %j", (name, expected) => expect(initialDisplayName(name)).toBe(expected));

  it("nu scoate niciodată numele întreg al unui client cu două sau mai multe cuvinte", () => {
    const shown = initialDisplayName("Maria Popescu-Vasilescu");
    expect(shown).toBe("Maria P.");
    expect(shown).not.toContain("Popescu");
  });
});
