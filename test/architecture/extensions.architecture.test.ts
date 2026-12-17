/**
 * Extensiile și actualizările (Faza 19): regulile care nu se negociază, păzite de test.
 *  - lista punctelor de extensie e mică și fără bani; niciun nume nu atinge prețuri, stoc, plăți, TVA, facturi, rezervări, puncte,
 *    vouchere sau totaluri; nu există `price.calculate` și niciun hook care poate anula sau bloca;
 *  - nicio dată sensibilă în schemele evenimentelor;
 *  - registrul stă pe `globalThis` (Symbol.for), nu într-o variabilă de modul;
 *  - nicio cerere de rețea către exterior în modulele noi; fără `eval`, `new Function`, `vm`, `child_process`;
 *  - nicio cale din browser nu scrie în folderul `extensions/`: acolo scriu doar oamenii cu acces la server;
 *  - `packages/core` nu depinde de extensii (codul comenzilor, plăților și stocului rămâne neatins);
 *  - `@ecom/extensions` nu ajunge în bundle-ul de browser.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { isSensitiveKey } from "../../packages/shared/src/redact";
import {
  EVENT_NAMES,
  EVENT_SCHEMAS,
  FILTER_NAMES,
  FILTER_SCHEMAS,
} from "../../packages/extensions/src/hook-points";
import { read, root } from "../support/repo-files";

interface Source {
  path: string;
  content: string;
}

function walk(dir: string, out: Source[] = []): Source[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mjs|sh)$/.test(name))
      out.push({
        path: relative(root, full).split(sep).join("/"),
        content: readFileSync(full, "utf8"),
      });
  }
  return out;
}

const stripComments = (text: string): string =>
  text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const isTest = (path: string) => /\.(test|integration\.test|e2e)\.tsx?$/.test(path);

/** Fișierele noi ale fazei, în afara testelor. */
const NEW_MODULES = (): Source[] =>
  [
    ...walk(join(root, "packages/extensions/src")),
    ...walk(join(root, "packages/core/src/system")),
    ...[
      "packages/jobs/src/extension-events.ts",
      "apps/web/src/lib/system.ts",
      "apps/web/src/lib/extensions-boot.ts",
      "apps/web/src/lib/storefront-extensions.ts",
    ].map((path) => ({ path, content: readFileSync(join(root, path), "utf8") })),
    ...walk(join(root, "apps/web/src/components/admin/system")),
    ...walk(join(root, "apps/web/src/app/(admin)/admin/sistem")),
    {
      path: "packages/core/scripts/system-record.ts",
      content: read("packages/core/scripts/system-record.ts"),
    },
  ].filter((file) => !isTest(file.path));

describe("punctele de extensie: o listă mică, fără bani", () => {
  const FORBIDDEN_NAME =
    /price|pret|stock|stoc|payment|plat|tax|vat|tva|invoice|factur|reserv|rezerv|point|puncte|voucher|total|cost|discount|coupon|cupon|refund|ramburs|checkout|cart|before|cancel|block|validate/i;

  it("cel mult 3 evenimente și 2 filtre", () => {
    expect(EVENT_NAMES.length).toBeLessThanOrEqual(3);
    expect(FILTER_NAMES.length).toBeLessThanOrEqual(2);
  });

  it("niciun nume de eveniment sau filtru nu atinge banii sau nu poate anula ceva", () => {
    const names = [...EVENT_NAMES.map(String), ...FILTER_NAMES.map(String)];
    // «order.paid» vorbește despre o plată deja confirmată (notificare), nu o poate schimba; restul numelor rămân curate
    const suspicious = names.filter((name) => FORBIDDEN_NAME.test(name));
    expect(suspicious).toEqual([]);
  });

  it("nu există `price.calculate` nicăieri în cod, în afara documentației", () => {
    for (const file of NEW_MODULES())
      expect(stripComments(file.content), file.path).not.toMatch(/price\.calculate/);
    expect(EVENT_NAMES as string[]).not.toContain("price.calculate");
    expect(FILTER_NAMES as string[]).not.toContain("price.calculate");
  });

  it("evenimentele sunt notificări: fără `before`, fără valoare întoarsă folosită", () => {
    const dispatch = read("packages/extensions/src/dispatch.ts");
    // valoarea întoarsă de un handler nu se citește: handlerul e chemat prin `withTimeout(() => handler(copy))`
    expect(dispatch).toMatch(
      /await withTimeout\(\(\) => registration\.handler\(copy as never\), timeoutMs\)/,
    );
    expect(dispatch).not.toMatch(/const\s+\w+\s*=\s*await\s+registration\.handler/);
  });

  it("schemele evenimentelor sunt stricte și fără câmpuri sensibile sau de cost", () => {
    for (const name of EVENT_NAMES) {
      const shape = (EVENT_SCHEMAS[name] as unknown as { shape: Record<string, unknown> }).shape;
      for (const key of Object.keys(shape)) {
        expect(isSensitiveKey(key), `${name}.${key}`).toBe(false);
        expect(key, `${name}.${key}`).not.toMatch(/cost|iban|card|passw|secret|token|key/i);
      }
      expect(
        JSON.stringify((EVENT_SCHEMAS[name] as unknown as { _zod: { def: unknown } })._zod.def),
      ).toContain('"catchall"');
    }
    // emailul clientului apare doar la `order.placed`
    const withEmail = EVENT_NAMES.filter((name) =>
      Object.keys((EVENT_SCHEMAS[name] as unknown as { shape: object }).shape).includes("email"),
    );
    expect(withEmail).toEqual(["order.placed"]);
    for (const name of FILTER_NAMES) {
      const shape = (FILTER_SCHEMAS[name] as unknown as { shape: Record<string, unknown> }).shape;
      expect(Object.keys(shape)).toEqual(["text"]);
    }
  });
});

describe("registrul și încărcătorul", () => {
  it("registrul stă pe globalThis, sub un simbol global; nu există stare de modul", () => {
    const registry = stripComments(read("packages/extensions/src/registry.ts"));
    expect(registry).toMatch(/Symbol\.for\("ecom\.extensions\.registry\.v1"\)/);
    expect(registry).toMatch(/globalThis/);
    expect(registry).not.toMatch(/^(let|var)\s/m);
    expect(registry).not.toMatch(/^const\s+\w+\s*(:[^=]+)?=\s*(new Map|new Set|\[\]|\{\})/m);
  });

  it("erorile de rulare se recunosc după cod stabil, nu după `instanceof`", () => {
    for (const file of walk(join(root, "packages/extensions/src")).filter((f) => !isTest(f.path))) {
      const code = stripComments(file.content);
      // singura utilizare permisă: `error instanceof Error` (clasa nativă) și clasa de dezactivare internă a încărcătorului
      const hits =
        code.match(
          /instanceof\s+(?!Error\b|Disable\b|ExtensionRuntimeError\b|UnsafePathError\b)\w+/g,
        ) ?? [];
      expect(hits, file.path).toEqual([]);
    }
    expect(read("packages/extensions/src/dispatch.ts")).toMatch(/\.code === "EXTENSION_TIMEOUT"/);
  });

  it("încărcătorul nu folosește eval, new Function, vm sau procese", () => {
    for (const file of NEW_MODULES()) {
      const code = stripComments(file.content);
      expect(code, file.path).not.toMatch(
        /\beval\s*\(|new\s+Function\s*\(|["']node:vm["']|from\s+["']vm["']|child_process/,
      );
    }
  });

  it("importul dinamic al extensiilor e singurul din pachet și ocolește bundler-ul", () => {
    const loader = read("packages/extensions/src/loader.ts");
    expect(loader.match(/\bimport\(/g)).toHaveLength(1);
    expect(loader).toMatch(/webpackIgnore: true/);
    expect(loader).toMatch(/turbopackIgnore: true/);
    for (const file of NEW_MODULES().filter(
      (f) => f.path !== "packages/extensions/src/loader.ts",
    )) {
      expect(stripComments(file.content), file.path).not.toMatch(/\bimport\(\s*(?!["'])/);
    }
  });
});

describe("nicio cerere către exterior din modulele noi", () => {
  it("fără fetch, http, https, net, tls, dns, WebSocket, XMLHttpRequest", () => {
    for (const file of NEW_MODULES()) {
      const code = stripComments(file.content);
      expect(code, file.path).not.toMatch(
        /\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|from\s+["']node:(http|https|http2|net|tls|dgram|dns)["']|from\s+["'](http|https|net|tls|dgram|dns|axios|got|node-fetch|undici)["']|require\(["'](http|https|net)["']\)/,
      );
    }
  });

  it("scripturile de actualizare nu cheamă rețeaua", () => {
    for (const path of ["scripts/update.sh", "scripts/release-pack.sh"]) {
      const code = read(path).replace(/^\s*#.*$/gm, "");
      expect(code, path).not.toMatch(
        /(?<![\p{L}\w])(curl|wget|nc|ncat|scp|ssh|rsync|ftp)(?![\p{L}\w])/u,
      );
      expect(code, path).not.toMatch(/docker\s+(pull|push|login)|compose\s+(pull|push)/);
    }
  });
});

describe("nicio cale din browser nu scrie în folderul extensiilor", () => {
  const WRITES =
    /\b(writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream|mkdir|mkdirSync|rm|rmSync|unlink|unlinkSync|rename|renameSync|copyFile|copyFileSync|cp|cpSync|rmdir|rmdirSync|symlink|symlinkSync|truncate)\s*\(/;
  const WEB = (): Source[] =>
    walk(join(root, "apps/web/src")).filter(
      (f) => !isTest(f.path) && !f.path.startsWith("apps/web/src/messages/"),
    );

  it("`EXTENSIONS_DIR` apare doar în pornire, în ecranul de citire și în încărcător", () => {
    const allowed = new Set(["apps/web/src/lib/extensions-boot.ts", "apps/web/src/lib/system.ts"]);
    const used = [
      ...WEB(),
      ...walk(join(root, "packages")).filter(
        (f) => !isTest(f.path) && !f.path.includes("/node_modules/"),
      ),
    ].filter((f) => /EXTENSIONS_DIR|ECOM_EXTENSIONS_DIR/.test(stripComments(f.content)));
    const unexpected = used
      .map((f) => f.path)
      .filter(
        (path) =>
          !allowed.has(path) &&
          !path.startsWith("packages/config/") &&
          path !== "packages/jobs/src/extension-events.ts",
      );
    expect(unexpected, unexpected.join(", ")).toEqual([]);
  });

  it("fișierele care citesc folderul extensiilor nu au nicio funcție de scriere pe disc", () => {
    for (const file of WEB().filter((f) => /EXTENSIONS_DIR/.test(f.content))) {
      expect(stripComments(file.content), file.path).not.toMatch(WRITES);
    }
    for (const path of [
      "packages/extensions/src/loader.ts",
      "packages/extensions/src/paths.ts",
      "packages/extensions/src/boot.ts",
    ]) {
      expect(stripComments(read(path)), path).not.toMatch(WRITES);
    }
  });

  it("nicio rută sau acțiune de pe ecranele «Sistem» nu primește fișiere și nu scrie pe disc", () => {
    for (const file of walk(join(root, "apps/web/src/app/(admin)/admin/sistem"))) {
      expect(file.content, file.path).not.toMatch(
        /formData|FormData|\.arrayBuffer\(|multipart|createWriteStream/,
      );
      expect(stripComments(file.content), file.path).not.toMatch(WRITES);
    }
    for (const file of walk(join(root, "apps/web/src/components/admin/system"))) {
      expect(file.content, file.path).not.toMatch(/type=["']file["']|FileInput/);
    }
  });

  it("nicio rută API nu pomenește extensiile sau folderul lor", () => {
    for (const file of WEB().filter((f) => f.path.startsWith("apps/web/src/app/api/"))) {
      expect(file.content, file.path).not.toMatch(/@ecom\/extensions|extensions\//);
    }
  });
});

describe("dependențe între pachete", () => {
  it("packages/core nu depinde de @ecom/extensions (codul comenzilor, plăților și stocului nu știe de extensii)", () => {
    const pkg = JSON.parse(read("packages/core/package.json")) as {
      dependencies?: Record<string, string>;
    };
    expect(Object.keys(pkg.dependencies ?? {})).not.toContain("@ecom/extensions");
    for (const file of walk(join(root, "packages/core/src")).filter((f) => !isTest(f.path))) {
      expect(file.content, file.path).not.toMatch(/@ecom\/extensions/);
    }
  });

  it("`dispatchEvent` se cheamă doar din jobul de evenimente (worker), niciodată din cod de comenzi sau dintr-o cerere", () => {
    const callers = [...walk(join(root, "packages")), ...walk(join(root, "apps/web/src"))]
      .filter(
        (f) =>
          !isTest(f.path) &&
          !f.path.includes("/node_modules/") &&
          !f.path.startsWith("packages/extensions/"),
      )
      .filter((f) => /(?<![.\w])dispatchEvent\s*\(/.test(stripComments(f.content)))
      .map((f) => f.path);
    expect(callers, callers.join(", ")).toEqual(["packages/jobs/src/extension-events.ts"]);
  });

  it("`@ecom/extensions` nu se importă în componente de browser (decât ca tip)", () => {
    for (const file of walk(join(root, "apps/web/src")).filter((f) => !isTest(f.path))) {
      if (!/^\s*["']use client["']/.test(file.content)) continue;
      const bad = [
        ...file.content.matchAll(
          /^\s*import\s+(?!type\b)[^"';]*from\s+["']@ecom\/extensions["']/gm,
        ),
      ];
      expect(bad, file.path).toEqual([]);
    }
  });
});

describe("starea de sistem se scrie doar prin modulul `system`", () => {
  it('rândurile `group: "system"` se scriu doar din `system/state.ts`', () => {
    const writers = [...walk(join(root, "packages")), ...walk(join(root, "apps/web/src"))]
      .filter((f) => !isTest(f.path) && !f.path.includes("/node_modules/"))
      .filter((f) => /group:\s*["']system["']/.test(stripComments(f.content)))
      .map((f) => f.path)
      .sort();
    expect(writers, writers.join(", ")).toEqual(["packages/core/src/system/state.ts"]);
  });
});
