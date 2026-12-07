import { describe, expect, it } from "vitest";
import { renderLegalHtml } from "./legal-rich-text";

/**
 * HTML-ul unei pagini legale la AFIȘARE: se curăță din nou, cu regulile paginilor legale (fără scripturi și imagini,
 * legături doar «https://» sau interne), chiar dacă în bază ar fi ajuns altceva. Nu se are încredere în ce e stocat.
 */
describe("renderLegalHtml", () => {
  it("scoate scriptul, imaginea și legăturile nepermise dintr-un text stocat necurățat", async () => {
    const html = await renderLegalHtml(
      '<h2>Titlu</h2><p onclick="x()">Text <a href="javascript:alert(1)">unu</a> ' +
        '<a href="http://exemplu.test/x">doi</a> <a href="mailto:a@exemplu.test">trei</a> ' +
        '<a href="https://exemplu.test/bun">patru</a></p>' +
        "<script>alert(1)</script><iframe src=//x></iframe><img src=x onerror=alert(1)>",
    );
    expect(html).toContain("<h2>Titlu</h2>");
    expect(html).toContain('href="https://exemplu.test/bun"');
    for (const word of ["unu", "doi", "trei"]) expect(html).toContain(word);
    for (const bad of [
      "<script",
      "alert",
      "onclick",
      "javascript:",
      "http://",
      "mailto:",
      "<iframe",
      "<img",
      "onerror",
    ]) {
      expect(html, bad).not.toContain(bad);
    }
  });
});
