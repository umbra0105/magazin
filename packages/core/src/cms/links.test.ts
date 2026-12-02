import { describe, expect, it } from "vitest";
import { isSafeLink } from "./links";

describe("legăturile scrise de administrator", () => {
  it("acceptă căi interne și adrese https", () => {
    for (const ok of [
      "/",
      "/magazin",
      "/despre-noi?x=1#sus",
      "https://exemplu.ro",
      "https://exemplu.ro/cale?x=1",
      "HTTPS://exemplu.ro/",
    ]) {
      expect(isSafeLink(ok), ok).toBe(true);
    }
  });

  it("refuză orice altă schemă, adresele relative la protocol și formele care păcălesc browserul", () => {
    for (const bad of [
      "",
      "javascript:alert(1)",
      "JavaScript:alert(1)",
      "java\tscript:alert(1)",
      " javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "vbscript:x",
      "file:///etc/passwd",
      "http://exemplu.ro",
      "mailto:a@exemplu.ro",
      "tel:0700000000",
      "//alt-site.ro",
      "///alt-site.ro",
      "/\\alt-site.ro",
      "\\\\alt-site.ro",
      "https:alt-site.ro",
      "https://",
      "https:///cale",
      "https://utilizator:parola@exemplu.ro",
      "magazin",
      "./magazin",
      "/a b",
      "/a\u0000b",
      "/a b",
      "/​alt",
      `/${"a".repeat(500)}`,
    ]) {
      expect(isSafeLink(bad), JSON.stringify(bad)).toBe(false);
    }
  });
});
