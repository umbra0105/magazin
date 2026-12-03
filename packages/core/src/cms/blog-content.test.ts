import { describe, expect, it } from "vitest";
import { hasForbiddenBlogLink, sanitizeBlogHtml } from "./blog-content";

/** Curățarea textului articolelor (Faza 16c): aceeași listă albă ca descrierile, legături doar https sau interne. */
const MEDIA = "cmedia0000000000000001";
const clean = (html: string, allowed: string[] = [MEDIA]) =>
  sanitizeBlogHtml(html, new Set(allowed));

describe("sanitizeBlogHtml", () => {
  it("scoate scripturile, gestionarii de evenimente, stilurile și cadrele", () => {
    const { html } = clean(
      '<p onclick="x()" style="a:b" class="c">Salut<script>alert(1)</script></p><iframe src="https://x.test"></iframe><style>p{}</style><img src="x" onerror="alert(1)">',
    );
    expect(html).toBe("<p>Salut</p>");
  });

  it("păstrează doar imaginile din biblioteca media, fără adresa scrisă în HTML", () => {
    const { html, mediaIds } = clean(
      `<p>a</p><img data-media-id="${MEDIA}" src="https://alt.test/x.png" alt="Poză"><img data-media-id="cmedia0000000000000999" alt="Alta"><img src="https://alt.test/y.png">`,
    );
    expect(mediaIds).toEqual([MEDIA]);
    expect(html).toContain(`data-media-id="${MEDIA}"`);
    expect(html).not.toContain("alt.test");
    expect(html).not.toContain("999");
  });

  it("legăturile care nu sunt https sau interne devin text; imaginea de lângă ele rămâne", () => {
    const source = `<p><a href="http://x.test">h</a> <a href="mailto:a@b.test">m</a> <a href="javascript:alert(1)">j</a> <a href="//alt.test">p</a> <a href="/magazin">i</a> <a href="https://bun.test">s</a></p><img data-media-id="${MEDIA}" alt="Poză">`;
    const { html } = clean(source);
    expect(html).not.toContain("http://x.test");
    expect(html).not.toContain("mailto:");
    expect(html).not.toContain("javascript:");
    expect(html).not.toContain('href="//');
    expect(html).toContain('href="/magazin"');
    expect(html).toContain('href="https://bun.test"');
    expect(html).toContain(`<img alt="Poză" data-media-id="${MEDIA}" />`);
    expect(hasForbiddenBlogLink(source)).toBe(true);
    expect(hasForbiddenBlogLink('<a href="/x">x</a><a href="https://y.test">y</a>')).toBe(false);
  });

  it("un text gol iese lipsă, nu șir gol", () => {
    for (const html of ["", "   ", "<p></p>", "<script>x</script>"]) {
      expect(clean(html).html, html).toBeNull();
    }
  });
});
