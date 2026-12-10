import { describe, expect, it } from "vitest";
import {
  ROBOTS_DISALLOWED,
  SITEMAP_MAX_URLS,
  escapeXml,
  paginateSitemap,
  renderLlmsTxt,
  renderRobots,
  renderSitemap,
  renderSitemapIndex,
} from "./seo-files";

describe("escapeXml", () => {
  it("scapă caracterele speciale XML", () => {
    expect(escapeXml(`a & b <c> "d" 'e'`)).toBe("a &amp; b &lt;c&gt; &quot;d&quot; &apos;e&apos;");
  });
});

describe("renderSitemap", () => {
  const date = new Date("2030-01-02T03:04:05Z");

  it("adresă cu lastmod real și imaginea principală; fără priority și changefreq", () => {
    const xml = renderSitemap([
      {
        loc: "https://m.test/produs/a?x=1&y=2",
        lastmod: date,
        image: { loc: "https://cdn.test/a.webp", title: "Pompă <A>" },
      },
      { loc: "https://m.test/magazin" },
    ]);
    expect(xml).toContain("<loc>https://m.test/produs/a?x=1&amp;y=2</loc>");
    expect(xml).toContain("<lastmod>2030-01-02T03:04:05.000Z</lastmod>");
    expect(xml).toContain("<image:loc>https://cdn.test/a.webp</image:loc>");
    expect(xml).toContain("<image:title>Pompă &lt;A&gt;</image:title>");
    expect(xml).not.toContain("priority");
    expect(xml).not.toContain("changefreq");
    // o adresă fără lastmod nu primește unul inventat
    expect(xml.match(/<lastmod>/g)).toHaveLength(1);
  });

  it("nu depășește limita de adrese a unui fișier", () => {
    const many = Array.from({ length: SITEMAP_MAX_URLS + 5 }, (_, i) => ({
      loc: `https://m.test/${i}`,
    }));
    expect(renderSitemap(many).match(/<url>/g)).toHaveLength(SITEMAP_MAX_URLS);
  });
});

describe("renderRobots", () => {
  it("blochează zonele private și căutarea internă, trimite la sitemap", () => {
    const text = renderRobots("https://m.test/");
    for (const path of ["/admin", "/cont", "/cos", "/checkout", "/cautare", "/autentificare"]) {
      expect(text).toContain(`Disallow: ${path}`);
    }
    expect(text).toContain("Sitemap: https://m.test/sitemap.xml");
    expect(ROBOTS_DISALLOWED).toContain("/comanda");
    // linkul ofertei de plată e personal: nu se indexează
    expect(text).toContain("Disallow: /oferta");
    // catalogul nu e blocat
    expect(text).not.toMatch(/Disallow: \/(produs|categorie|magazin|brand)/);
  });
});

describe("renderLlmsTxt", () => {
  it("doar din datele primite, cu adrese absolute", () => {
    const text = renderLlmsTxt({
      base: "https://m.test",
      storeName: "Magazin",
      tagline: "Echipamente",
      categories: [{ name: "Pompe", path: "pompe" }],
      brands: [{ name: "Acme", slug: "acme" }],
    });
    expect(text).toContain("# Magazin");
    expect(text).toContain("> Echipamente");
    expect(text).toContain("[Pompe](https://m.test/categorie/pompe)");
    expect(text).toContain("[Acme](https://m.test/brand/acme)");
    expect(text).toContain("https://m.test/sitemap.xml");
  });

  it("fără fraza magazinului și fără mărci nu apar secțiuni goale", () => {
    const text = renderLlmsTxt({
      base: "https://m.test",
      storeName: "M",
      tagline: "",
      categories: [],
      brands: [],
    });
    expect(text).not.toContain(">");
    expect(text).not.toContain("## Mărci");
  });
});

describe("sitemap: XML valid cu orice text din baza de date (Faza 17d)", () => {
  it("caracterele de control și surogații singuri dintr-un titlu nu ajung în fișier", () => {
    const xml = renderSitemap([
      {
        loc: "https://m.test/produs/x",
        image: { loc: "https://m.test/a.jpg", title: "Pompă \u0000\u0008 \uD800 & «ghilimele» 😀" },
      },
    ]);
    // eslint-disable-next-line no-control-regex
    expect(xml).not.toMatch(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]|\uD800(?![\uDC00-\uDFFF])/);
    expect(xml).toContain("Pompă   &amp; «ghilimele» 😀");
  });
});

describe("sitemap împărțit peste limită (Faza 17d)", () => {
  const entries = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ loc: `https://m.test/p/${i}` }));

  it("sub limită: o singură pagină, fără index", () => {
    expect(paginateSitemap(entries(3), 10)).toHaveLength(1);
    expect(paginateSitemap([], 10)).toHaveLength(1);
  });

  it("peste limită: pagini de cel mult `limit` adrese, fără adrese pierdute sau repetate", () => {
    const pages = paginateSitemap(entries(25), 10);
    expect(pages.map((page) => page.length)).toEqual([10, 10, 5]);
    expect(pages.flat().map((entry) => entry.loc)).toEqual(entries(25).map((entry) => entry.loc));
  });

  it("indexul trimite la fiecare pagină, cu adresă absolută", () => {
    const xml = renderSitemapIndex("https://m.test/", 3);
    expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    for (const n of [1, 2, 3]) expect(xml).toContain(`<loc>https://m.test/sitemap/${n}.xml</loc>`);
    expect(xml).not.toContain("/sitemap/4.xml");
  });

  it("limita unui fișier e cea din protocol: 50.000 de adrese", () => {
    expect(SITEMAP_MAX_URLS).toBe(50_000);
  });
});

describe("robots.txt: adresele cu jeton și feed-ul (Faza 17d)", () => {
  it("dezabonările și confirmarea abonării nu se indexează", () => {
    const text = renderRobots("https://m.test");
    for (const path of [
      "/dezabonare-newsletter",
      "/dezabonare-recenzii",
      "/confirmare-newsletter",
    ]) {
      expect(text, path).toContain(`Disallow: ${path}`);
    }
  });

  it("feed-ul Merchant NU e blocat (Google trebuie să-l poată citi)", () => {
    expect(renderRobots("https://m.test")).not.toMatch(/Disallow: \/feed/);
    expect(ROBOTS_DISALLOWED.some((path) => path.startsWith("/feed"))).toBe(false);
  });
});
