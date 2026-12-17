import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { COOKIE_REGISTRY, type CookieEntry } from "../../packages/shared/src/cookies";

/**
 * Cookie-urile aplicației (Faza 16d). Orice cookie scris în cod trebuie să fie în registrul `@ecom/shared/cookies` (din el
 * se compune lista din politica de cookie-uri), iar unul care nu e strict necesar se scrie doar după verificarea acordului pe
 * categoria lui. Numele din registru se scriu o singură dată, în registru. Testul citește sursa ca text: scrieri prin
 * `cookies()` / `response.cookies`, `document.cookie =` și antete `Set-Cookie`.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const REGISTRY_FILE = "packages/shared/src/cookies.ts";

export interface SourceFile {
  path: string;
  content: string;
}

/** Funcțiile care compun șirul pentru `document.cookie`, cu constanta numelui pe care trebuie s-o folosească. */
const BUILDERS: Readonly<Record<string, string>> = { consentCookieString: "CONSENT_COOKIE" };

const strip = (content: string): string =>
  content.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");

/** Constantele text din sursă (și aliasurile lor), ca un nume scris prin constantă să poată fi urmărit. */
function constants(files: readonly SourceFile[]): Map<string, string> {
  const values = new Map<string, string>();
  const aliases = new Map<string, string>();
  for (const file of files) {
    const code = strip(file.content);
    for (const m of code.matchAll(/\bconst\s+([A-Z][A-Z0-9_]*)\s*(?::[^=\n]+)?=\s*"([^"]*)"/g)) {
      values.set(m[1] as string, m[2] as string);
    }
    for (const m of code.matchAll(/\bconst\s+([A-Z][A-Z0-9_]*)\s*=\s*([A-Z][A-Z0-9_]*)\s*;/g)) {
      aliases.set(m[1] as string, m[2] as string);
    }
  }
  for (let round = 0; round < 3; round += 1) {
    for (const [name, target] of aliases) {
      const value = values.get(target);
      if (value !== undefined) values.set(name, value);
    }
  }
  return values;
}

export interface CookieWrite {
  path: string;
  /** Primul argument (sau partea din dreapta a lui `document.cookie =`), așa cum e scris. */
  written: string;
  /** Numele cookie-ului, dacă se poate citi din sursă. */
  name: string | null;
}

export function findCookieWrites(files: readonly SourceFile[]): CookieWrite[] {
  const known = constants(files);
  const resolve = (token: string): string | null => {
    const literal = /^["'`]([^"'`$]+)["'`]$/.exec(token);
    return literal ? (literal[1] as string) : (known.get(token) ?? null);
  };
  const writes: CookieWrite[] = [];
  for (const file of files) {
    const code = strip(file.content);
    const stores = [
      ...code.matchAll(/\b(?:const|let)\s+(\w+)\s*=\s*(?:await\s+)?cookies\(\)/g),
    ].map((m) => m[1] as string);
    const targets = [
      String.raw`\(\s*await\s+cookies\(\)\s*\)`,
      String.raw`\bcookies\(\)`,
      String.raw`\.cookies`,
      ...stores.map((name) => String.raw`\b${name}`),
    ].join("|");
    const call = new RegExp(
      `(?:${targets})\\s*\\.set\\(\\s*(?:\\{\\s*name:\\s*)?([^,)\\s}]+)`,
      "g",
    );
    for (const m of code.matchAll(call)) {
      const written = m[1] as string;
      writes.push({ path: file.path, written, name: resolve(written) });
    }
    for (const m of code.matchAll(/\bdocument\.cookie\s*=(?!=)\s*([^;\n]+)([^\n]*)/g)) {
      const written = (m[1] as string).trim();
      // ștergerea unui cookie (expirat pe loc) nu e o scriere: nu pune nimic în browser (Faza 17d: curățarea cookie-urilor _ga la retragere)
      if (/Max-Age=0\b|Expires=Thu,\s*01 Jan 1970/i.test(`${m[1]}${m[2]}`)) continue;
      const builder = /^(\w+)\(/.exec(written)?.[1];
      const template = /^`\$\{(\w+)\}=/.exec(written)?.[1];
      const literal = /^["'`]([^=$"'`]+)=/.exec(written)?.[1];
      const constant = (builder && BUILDERS[builder]) || template;
      writes.push({
        path: file.path,
        written,
        name: constant ? (known.get(constant) ?? null) : (literal ?? null),
      });
    }
    for (const m of code.matchAll(/["'`]set-cookie["'`]/gi)) {
      writes.push({ path: file.path, written: m[0], name: null });
    }
  }
  return writes;
}

export function findCookieViolations(
  files: readonly SourceFile[],
  registry: readonly CookieEntry[],
): string[] {
  const problems: string[] = [];
  const known = constants(files);
  for (const write of findCookieWrites(files)) {
    const entry = registry.find(
      (cookie) => cookie.name === write.name || cookie.secureName === write.name,
    );
    if (!entry) {
      problems.push(`${write.path}: scrie un cookie care nu e în registru: ${write.written}`);
      continue;
    }
    if (entry.category === "necessary") continue;
    const content = files.find((file) => file.path === write.path)?.content ?? "";
    const asked = new RegExp(`isConsentGiven\\([^)]*["']${entry.category}["']`);
    if (!asked.test(strip(content))) {
      problems.push(
        `${write.path}: «${entry.name}» (${entry.category}) se scrie fără verificarea acordului pe categoria lui`,
      );
    }
  }
  // numele se scriu o singură dată, în registru
  for (const file of files) {
    if (file.path === REGISTRY_FILE) continue;
    const code = strip(file.content);
    for (const cookie of registry) {
      if (new RegExp(`["'\`]${cookie.name.replaceAll(".", "\\.")}["'\`]`).test(code)) {
        problems.push(`${file.path}: numele «${cookie.name}» scris în afara registrului`);
      }
    }
  }
  // constructorii de șiruri pentru `document.cookie` chiar folosesc constanta declarată
  for (const [builder, constant] of Object.entries(BUILDERS)) {
    for (const file of files) {
      const code = strip(file.content);
      const start = code.indexOf(`function ${builder}(`);
      if (start >= 0 && !code.slice(start, start + 400).includes(`\`\${${constant}}=`)) {
        problems.push(`${file.path}: ${builder} nu mai scrie cookie-ul ${constant}`);
      }
      if (start >= 0 && !known.has(constant))
        problems.push(`${file.path}: ${constant} necunoscută`);
    }
  }
  return problems;
}

const SKIP = new Set(["node_modules", ".next", ".turbo", "dist", "coverage", "generated", "test"]);

function walk(dir: string, out: SourceFile[] = []): SourceFile[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name) || name.startsWith(".next")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mjs)$/.test(name) && !/\.(test|spec)\.[cm]?tsx?$/.test(name)) {
      out.push({
        path: relative(root, full).replaceAll("\\", "/"),
        content: readFileSync(full, "utf8"),
      });
    }
  }
  return out;
}

const entry = (name: string, category: CookieEntry["category"]): CookieEntry => ({
  name,
  category,
  purpose: "cart",
  duration: { seconds: 1 },
  httpOnly: false,
  provider: "own",
});

describe("registrul cookie-urilor (cazuri sintetice)", () => {
  const registry = [entry("cos", "necessary"), entry("statistici", "analytics")];
  const check = (content: string) => findCookieViolations([{ path: "a.ts", content }], registry);

  it("prinde un cookie în afara registrului, oricum ar fi scris", () => {
    for (const bad of [
      '(await cookies()).set("nou", x);',
      'cookies().set("nou", x);',
      'const jar = await cookies();\njar.set("nou", x);',
      'response.cookies.set({ name: "nou", value: x });',
      'const N = "nou";\n(await cookies()).set(N, x);',
      "(await cookies()).set(necunoscut, x);",
      'document.cookie = "nou=1; Path=/";',
      "document.cookie = `${necunoscut}=1`;",
      "document.cookie = compune();",
      'headers.append("Set-Cookie", "nou=1");',
    ]) {
      expect(check(bad), bad).toEqual([expect.stringContaining("nu e în registru")]);
    }
  });

  it("un cookie care cere acord se scrie doar după verificarea categoriei lui", () => {
    const write = "const S = STAT;\n(await cookies()).set(S, x);";
    const define = { path: "b.ts", content: 'export const STAT = "statistici";' };
    const run = (content: string) =>
      findCookieViolations(
        [{ path: "a.ts", content }, define],
        [entry("statistici", "analytics")],
      ).filter((problem) => problem.startsWith("a.ts"));
    expect(run(write)).toEqual([expect.stringContaining("fără verificarea acordului")]);
    expect(run(`if (isConsentGiven(choices, "marketing")) {}\n${write}`)).toHaveLength(1);
    expect(run(`if (isConsentGiven(choices, "analytics")) {\n${write}\n}`)).toEqual([]);
  });

  it("numele din registru nu se repetă în alte fișiere; comentariile nu contează", () => {
    expect(check('const COPIE = "cos";')).toEqual([
      expect.stringContaining("în afara registrului"),
    ]);
    expect(check('// cookies().set("nou", 1)\n/* document.cookie = "nou=1" */')).toEqual([]);
  });

  it("ștergerea unui cookie (Max-Age=0 sau expirat în 1970) nu e o scriere; o scriere obișnuită rămâne prinsă", () => {
    for (const deletion of [
      "document.cookie = `${name}=; Max-Age=0; Path=/`;",
      "document.cookie = `${name}=; Expires=Thu, 01 Jan 1970 00:00:00 GMT; Path=/`;",
      'document.cookie = "vechi=; max-age=0";',
    ]) {
      expect(check(deletion), deletion).toEqual([]);
      expect(findCookieWrites([{ path: "a.ts", content: deletion }]), deletion).toEqual([]);
    }
    expect(check("document.cookie = `${name}=1; Max-Age=60`;")).toEqual([
      expect.stringContaining("nu e în registru"),
    ]);
  });

  it("nu confundă citirile și alte `.set`", () => {
    expect(
      check('map.set("a", 1);\n(await cookies()).get(x);\nif (document.cookie === "") {}'),
    ).toEqual([]);
  });
});

describe("registrul cookie-urilor (sursa reală)", () => {
  const files = [
    ...walk(join(root, "apps/web/src")),
    ...readdirSync(join(root, "packages")).flatMap((name) =>
      walk(join(root, "packages", name, "src")),
    ),
  ];

  it("scanează scrierile reale (nu trece în gol): coșul, accesul la comandă, acordul", () => {
    expect(
      findCookieWrites(files)
        .map((write) => write.name)
        .sort(),
    ).toEqual([
      "ecom_cart",
      "ecom_consent",
      // sesiunea asistentului de instalare (Faza 18c): pusă după cod, reînnoită la pași, ștearsă la finalizare
      "ecom_install",
      "ecom_order",
    ]);
  });

  it("nicio scriere în afara registrului și niciun nume repetat", () => {
    expect(findCookieViolations(files, COOKIE_REGISTRY)).toEqual([]);
  });
});
