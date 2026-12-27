import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Neutralitatea pachetului în sursa vitrinei și a emailurilor (Faza 18d, `docs/08` §6, liniile 1 și 3): un pachet proaspăt nu
 * trimite vizitatorul spre o adresă a cuiva, nu are un email scris în cod și nu are un ID de analytics hardcodat. Pică la:
 *
 *  - o adresă `http(s)://` către o gazdă din afara listei de mai jos (gazde rezervate pentru exemple și probe, spații de nume XML,
 *    plus trei excepții motivate);
 *  - o adresă de email în afara domeniilor rezervate pentru exemple (`.invalid`, `.test`, `example.*`, `exemplu.*`);
 *  - un ID de măsurare real (`G-…`, `GTM-…`, `UA-…`, `AW-…`); formele cu «X» (`G-XXXXXXXXXX`) sunt model de câmp.
 *
 * Comentariile nu se verifică. Lista de excepții e minimă: fiecare are motivul ei și testul pică dacă o excepție nu mai e folosită.
 * Citește sursa ca text; `findNeutralityViolations` e pură și testată pe intrări sintetice (mutanți).
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const SOURCE_DIRS = [
  "apps/web/src",
  "packages/ui/src/storefront",
  "packages/emails/src",
  "packages/shared/src",
];

export interface SourceFile {
  path: string;
  content: string;
}

/** Gazde permise în orice fișier: rezervate pentru exemple, probe și spații de nume XML (nu sunt adrese ale cuiva). */
const RESERVED_HOST =
  /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]|.*\.(invalid|test|localhost)|example\.(com|org|net)|exemplu\.[a-z]+|.*\.exemplu|exemplu|www\.w3\.org|schema\.org|www\.sitemaps\.org)$/i;

/** Excepții de URL, pe fișier și gazdă; fiecare spune de ce nu e un link către cineva. */
export const URL_EXCEPTIONS: ReadonlyArray<{ path: string; host: string; why: string }> = [
  {
    path: "packages/emails/src/render-template.ts",
    host: "europa.eu",
    why: "datele de previzualizare a confirmării: aceeași pagină «Your Europe» pe care o primește clientul",
  },
  {
    path: "packages/shared/src/legal.ts",
    host: "europa.eu",
    why: "pagina «Your Europe» despre garanții, cerută de ghidul Comisiei pentru notificarea armonizată",
  },
  {
    path: "apps/web/src/lib/seo-files.ts",
    host: "www.google.com",
    why: "spațiul de nume XML al sitemap-ului de imagini (`/schemas/sitemap-image/1.1`)",
  },
  {
    path: "apps/web/src/lib/storefront-urls.ts",
    host: "www.google.com",
    why: "legătura «Vezi pe hartă» se construiește din adresa firmei (setare), nu din una scrisă în cod",
  },
  {
    path: "apps/web/src/lib/third-party-scripts.ts",
    host: "www.googletagmanager.com",
    why: "încărcătorul GA4: doar cu ID-ul de măsurare din setări și doar după acordul pentru cookie-uri analitice",
  },
  {
    path: "packages/shared/src/legal.ts",
    host: "www.anpc.ro",
    why: "adresă oficială impusă de lege oricărui magazin din România; e doar valoarea implicită a setării, nu date ale unei firme",
  },
  {
    path: "packages/shared/src/legal.ts",
    host: "reclamatiisal.anpc.ro",
    why: "adresă oficială impusă de lege oricărui magazin din România; e doar valoarea implicită a setării, nu date ale unei firme",
  },
];

const EMAIL = /[A-Za-z0-9._%+-]+@([A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+)/g;
const RESERVED_EMAIL_DOMAIN =
  /(^|\.)(invalid|test|localhost)$|^(example\.(com|org|net)|exemplu\.[a-z]+|magazin\.exemplu)$/i;
const ANALYTICS_ID = /\b(G-[A-Z0-9]{8,12}|GTM-[A-Z0-9]{5,8}|UA-\d{4,}-\d+|AW-\d{6,})\b/g;
const URL_IN_CODE = /https?:\/\/([A-Za-z0-9.[\]:-]+)/g;

const stripComments = (content: string): string =>
  content
    .replace(/\/\*[\s\S]*?\*\//g, "")
    // comentariu de linie: nu taie «https://» din șiruri (cere spațiu sau început de rând înaintea «//»)
    .replace(/(^|\s)\/\/.*$/gm, "$1");

const hostOf = (raw: string): string => raw.replace(/:\d+$/, "").toLowerCase();

export function findNeutralityViolations(files: readonly SourceFile[]): string[] {
  const violations: string[] = [];
  for (const { path, content } of files) {
    if (/\.(test|e2e|spec)\.tsx?$/.test(path) || /(^|\/)(test-utils|harness-[^/]*)\//.test(path)) {
      continue;
    }
    const code = stripComments(content);
    const lines = code.split("\n");
    lines.forEach((text, index) => {
      const at = `${path}:${index + 1}`;
      for (const match of text.matchAll(URL_IN_CODE)) {
        const host = hostOf(match[1] ?? "");
        // adresa construită cu o variabilă (`https://${domeniu}`) nu are gazdă scrisă în cod
        if (!/[a-z0-9]/.test(host) || host.startsWith("$")) continue;
        if (RESERVED_HOST.test(host)) continue;
        if (URL_EXCEPTIONS.some((rule) => rule.path === path && rule.host === host)) continue;
        violations.push(`${at}: adresă externă scrisă în cod (${host})`);
      }
      for (const match of text.matchAll(EMAIL)) {
        const domain = (match[1] ?? "").toLowerCase();
        if (/\.(png|jpe?g|webp|avif|svg|gif|css|js|ts)$/.test(domain)) continue;
        if (!RESERVED_EMAIL_DOMAIN.test(domain)) {
          violations.push(`${at}: adresă de email scrisă în cod (domeniul ${domain})`);
        }
      }
      for (const match of text.matchAll(ANALYTICS_ID)) {
        // modelul de câmp (`G-XXXXXXXXXX`) nu e un ID
        if (/^[A-Z]+-X+$/.test(match[1] ?? "")) continue;
        violations.push(`${at}: ID de analytics scris în cod (${match[1]?.slice(0, 2)}…)`);
      }
    });
  }
  return violations;
}

function sources(dir: string): SourceFile[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === "node_modules" ? [] : sources(full);
    if (!/\.(ts|tsx)$/.test(name)) return [];
    return [
      { path: relative(root, full).replaceAll("\\", "/"), content: readFileSync(full, "utf8") },
    ];
  });
}

const file = (path: string, content: string): SourceFile => ({ path, content });

describe("neutralitatea sursei vitrinei (cazuri sintetice, mutanți)", () => {
  it("pică la o adresă externă scrisă în cod", () => {
    expect(
      findNeutralityViolations([
        file("apps/web/src/x.tsx", '<a href="https://firma-mea.ro/oferta">'),
      ]),
    ).toHaveLength(1);
    expect(
      findNeutralityViolations([file("apps/web/src/x.ts", "const u = 'http://www.altsite.com';")]),
    ).toHaveLength(1);
  });

  it("pică la un email scris în cod, pe un domeniu care nu e rezervat", () => {
    expect(
      findNeutralityViolations([file("apps/web/src/x.ts", 'const a = "eu@firma.ro";')]),
    ).toHaveLength(1);
    expect(
      findNeutralityViolations([file("packages/emails/src/x.ts", "to: 'office@gmail.com'")]),
    ).toHaveLength(1);
  });

  it("pică la un ID de analytics real, nu la modelul cu «X»", () => {
    for (const id of ["G-AB12CD34EF", "GTM-ABC1234", "UA-123456-1"]) {
      expect(
        findNeutralityViolations([file("apps/web/src/x.ts", `const id = "${id}";`)]),
        id,
      ).toHaveLength(1);
    }
    expect(
      findNeutralityViolations([file("apps/web/src/x.ts", 'placeholder: "G-XXXXXXXXXX"')]),
    ).toEqual([]);
  });

  it("nu pică la gazde și domenii rezervate, la adrese construite din variabile, la comentarii, la teste și la harness", () => {
    expect(
      findNeutralityViolations([
        file("apps/web/src/a.ts", 'const a = "http://localhost:3000";'),
        file("apps/web/src/b.ts", 'const b = "https://scripturi.example.invalid/s.js";'),
        file("apps/web/src/c.ts", "const c = `https://${domain}/x`;"),
        file("apps/web/src/d.ts", "// vezi https://firma-mea.ro și eu@firma.ro\nconst d = 1;"),
        file("apps/web/src/e.ts", "/* https://firma-mea.ro */ const e = 1;"),
        file("apps/web/src/f.ts", 'const f = "contact@exemplu.test";'),
        file("apps/web/src/g.test.ts", 'const g = "https://firma-mea.ro";'),
        file(
          "apps/web/src/app/(storefront)/harness-vitrina/x/page.e2e.tsx",
          'const h = "https://firma-mea.ro";',
        ),
        file("apps/web/src/i.ts", 'xmlns="http://www.w3.org/2000/svg"'),
      ]),
    ).toEqual([]);
  });

  it("excepțiile se aplică doar fișierului și gazdei lor", () => {
    const url = 'const u = "https://www.googletagmanager.com/gtag/js";';
    expect(
      findNeutralityViolations([file("apps/web/src/lib/third-party-scripts.ts", url)]),
    ).toEqual([]);
    expect(findNeutralityViolations([file("apps/web/src/lib/altceva.ts", url)])).toHaveLength(1);
    expect(
      findNeutralityViolations([
        file("apps/web/src/lib/third-party-scripts.ts", 'const u = "https://alt-host.ro/x";'),
      ]),
    ).toHaveLength(1);
  });

  it("raportează fișierul și linia, nu doar numărul", () => {
    const [problem] = findNeutralityViolations([
      file("apps/web/src/x.ts", 'const ok = 1;\nconst bad = "https://firma-mea.ro";'),
    ]);
    expect(problem).toContain("apps/web/src/x.ts:2");
  });
});

describe("sursa reală a vitrinei și a emailurilor", () => {
  const files = SOURCE_DIRS.flatMap((dir) => sources(join(root, dir)));

  it("nu are adrese externe, emailuri sau ID-uri de analytics scrise în cod", () => {
    expect(findNeutralityViolations(files)).toEqual([]);
  });

  it("garda nu trece pe gol: fiecare excepție de URL din scop chiar e folosită", () => {
    expect(files.length).toBeGreaterThan(200);
    for (const rule of URL_EXCEPTIONS) {
      const found = files.find((entry) => entry.path === rule.path);
      expect(found, `${rule.path} nu mai există`).toBeDefined();
      if (!found) continue;
      const hosts = [...stripComments(found.content).matchAll(URL_IN_CODE)].map((m) =>
        hostOf(m[1] ?? ""),
      );
      expect(hosts, `${rule.path} nu mai folosește ${rule.host}`).toContain(rule.host);
    }
  });
});
