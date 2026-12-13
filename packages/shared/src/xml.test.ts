import { describe, expect, it } from "vitest";
import { escapeXml, stripInvalidXmlChars } from "./xml";

describe("stripInvalidXmlChars", () => {
  it("scoate caracterele de control interzise de XML 1.0, dar păstrează tab, rând nou și retur", () => {
    expect(stripInvalidXmlChars("a\u0000b\u0001c\u0008d\u000be\u000cf\u000eg\u001fh")).toBe(
      "abcdefgh",
    );
    expect(stripInvalidXmlChars("a\tb\nc\rd")).toBe("a\tb\nc\rd");
  });

  it("scoate U+FFFE, U+FFFF și surogații singuri; păstrează perechile (emoji) și diacriticele", () => {
    expect(stripInvalidXmlChars("x￾y￿z")).toBe("xyz");
    expect(stripInvalidXmlChars("a\uD800b")).toBe("ab");
    expect(stripInvalidXmlChars("a\uDC00b")).toBe("ab");
    expect(stripInvalidXmlChars("Pompă 😀 șț")).toBe("Pompă 😀 șț");
  });
});

describe("escapeXml", () => {
  it("scapă cele cinci caractere speciale și scoate caracterele nepermise", () => {
    expect(escapeXml(`Tom & "Jerry" <b>'x'</b>\u0000`)).toBe(
      "Tom &amp; &quot;Jerry&quot; &lt;b&gt;&apos;x&apos;&lt;/b&gt;",
    );
  });

  it("nu scapă de două ori un & deja scris ca entitate: textul e text, nu markup", () => {
    expect(escapeXml("a &amp; b")).toBe("a &amp;amp; b");
  });
});
