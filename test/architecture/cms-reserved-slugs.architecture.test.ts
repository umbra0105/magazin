import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DEFAULT_MENU_ITEMS, defaultHomeBlocks } from "../../packages/core/src/cms/defaults";
import { isPageSlugShape, RESERVED_PAGE_SLUGS } from "../../packages/core/src/cms/page-slug";
import { legacyAdminRedirects } from "../../apps/web/src/lib/admin-redirects";
import { adminPrivateHeaders } from "../../apps/web/src/lib/admin-headers";

/**
 * Paginile de conținut răspund la «/<slug>» (ruta dinamică de nivel superior). Rutele din cod au prioritate, deci o pagină
 * cu aceeași adresă n-ar fi niciodată afișată. Regula (Faza 16a): orice segment de nivel superior al aplicației (dosar de
 * rute, în afara grupurilor «(…)» și a segmentelor dinamice) și orice prefix din `next.config` e în lista adreselor
 * rezervate. O rută nouă fără intrare pică testul.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const APP = join(root, "apps/web/src/app");

/** Adresele de conținut planificate: LIBERE pentru pagini; dacă apare o rută în cod cu un asemenea nume, trebuie decis. */
const FREE_FOR_PAGES = [
  "contact",
  "despre-noi",
  "livrare-si-plata",
  "intrebari-frecvente",
  "garantii",
  "politica-cookie-uri",
  "politica-de-retur",
  "gdpr",
  "anpc",
];

export interface Dir {
  name: string;
  children: readonly Dir[];
}

/** Segmentele de nivel superior din arborele de dosare al rutelor: grupurile «(…)» se deschid, dinamicele nu contează. */
export function topLevelSegments(dirs: readonly Dir[]): string[] {
  const out = new Set<string>();
  for (const dir of dirs) {
    if (/^\(.*\)$/.test(dir.name)) topLevelSegments(dir.children).forEach((s) => out.add(s));
    else if (!dir.name.startsWith("[") && !dir.name.startsWith("_") && !dir.name.startsWith("@")) {
      out.add(dir.name);
    }
  }
  return [...out].sort();
}

/** Segmentele care ar putea fi scrise ca adresă de pagină (cele cu punct, ex. «sitemap.xml», nu pot) și nu sunt rezervate. */
export function unreserved(segments: readonly string[], reserved: ReadonlySet<string>): string[] {
  return segments.filter((segment) => isPageSlugShape(segment) && !reserved.has(segment));
}

function readDirs(path: string): Dir[] {
  return readdirSync(path)
    .filter((name) => statSync(join(path, name)).isDirectory())
    .map((name) => ({ name, children: /^\(.*\)$/.test(name) ? readDirs(join(path, name)) : [] }));
}

describe("adresele rezervate ale paginilor (cazuri sintetice)", () => {
  const dirs: Dir[] = [
    {
      name: "(storefront)",
      children: [
        { name: "cos", children: [] },
        { name: "[slug]", children: [] },
        { name: "(x)", children: [{ name: "nou", children: [] }] },
      ],
    },
    { name: "api", children: [] },
    { name: "sitemap.xml", children: [] },
  ];

  it("deschide grupurile, ignoră segmentele dinamice și fișierele cu punct", () => {
    expect(topLevelSegments(dirs)).toEqual(["api", "cos", "nou", "sitemap.xml"]);
    expect(unreserved(topLevelSegments(dirs), new Set(["api", "cos"]))).toEqual(["nou"]);
  });
});

describe("adresele rezervate ale paginilor (sursa reală)", () => {
  const segments = topLevelSegments(readDirs(APP));

  it("scanează rutele reale (nu trece în gol)", () => {
    expect(segments).toEqual(expect.arrayContaining(["admin", "api", "cos", "magazin", "produs"]));
  });

  it("orice rută de nivel superior e în lista rezervată", () => {
    expect(unreserved(segments, RESERVED_PAGE_SLUGS)).toEqual([]);
  });

  it("prefixele din next.config (redirecturi și antete) sunt rezervate", () => {
    const config = readFileSync(join(root, "apps/web/next.config.ts"), "utf8");
    const sources = [
      ...[...config.matchAll(/source:\s*"(\/[^"]*)"/g)].map((m) => m[1] as string),
      ...legacyAdminRedirects().map((redirect) => redirect.source),
      ...adminPrivateHeaders().map((rule) => rule.source),
    ];
    expect(sources.length).toBeGreaterThan(3);
    const prefixes = [...new Set(sources.map((source) => source.split("/")[1] ?? ""))];
    expect(unreserved(prefixes, RESERVED_PAGE_SLUGS)).toEqual([]);
  });

  it("meniurile și blocurile de pornire (seed și rezervă) leagă doar spre rute care există", () => {
    const links = [
      ...Object.values(DEFAULT_MENU_ITEMS).flatMap((items) => items.map((item) => item.url)),
      ...JSON.stringify(defaultHomeBlocks()).matchAll(/"(?:button|link)Href":"([^"]+)"/g),
    ].map((link) => (typeof link === "string" ? link : (link[1] as string)));
    expect(links.length).toBeGreaterThan(3);
    for (const link of links) {
      const segment = link.split("/")[1] ?? "";
      expect(segments, link).toContain(segment);
    }
  });

  it("adresele de conținut planificate sunt libere și nu au rută în cod", () => {
    for (const slug of FREE_FOR_PAGES) {
      expect(RESERVED_PAGE_SLUGS.has(slug), slug).toBe(false);
      expect(segments, slug).not.toContain(slug);
    }
  });
});
