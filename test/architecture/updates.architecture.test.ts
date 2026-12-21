/**
 * Actualizările (Faza 19): regulile care nu se negociază, păzite de test.
 *  - nicio cerere de rețea către exterior din modulele de actualizare (nicio verificare online, niciun telemetrie);
 *  - fără `eval`, `new Function`, `vm`, `child_process` în ele;
 *  - `update.sh` și `release-pack.sh` nu cheamă rețeaua; `update.sh` nu construiește imagini și nu scrie în `.env`;
 *  - ecranele «Sistem» nu primesc fișiere și nu scriu pe disc;
 *  - starea de sistem (`system.*`) se scrie doar prin modulul `system`.
 */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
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

/** Modulele de actualizare, în afara testelor. */
const UPDATE_MODULES = (): Source[] =>
  [
    ...walk(join(root, "packages/core/src/system")),
    ...walk(join(root, "packages/config/src")).filter((f) => f.path.endsWith("semver.ts")),
    ...["apps/web/src/lib/system.ts", "packages/core/scripts/system-record.ts"].map((path) => ({
      path,
      content: read(path),
    })),
    ...walk(join(root, "apps/web/src/components/admin/system")),
    ...walk(join(root, "apps/web/src/app/(admin)/admin/sistem")),
  ].filter((file) => !isTest(file.path));

describe("modulele de actualizare nu cheamă exteriorul", () => {
  it("fără fetch, http, https, net, tls, dns, WebSocket, XMLHttpRequest", () => {
    for (const file of UPDATE_MODULES()) {
      expect(stripComments(file.content), file.path).not.toMatch(
        /\bfetch\s*\(|\bXMLHttpRequest\b|\bWebSocket\b|from\s+["']node:(http|https|http2|net|tls|dgram|dns)["']|from\s+["'](http|https|net|tls|dgram|dns|axios|got|node-fetch|undici)["']|require\(["'](http|https|net)["']\)/,
      );
    }
  });

  it("fără eval, new Function, vm sau procese", () => {
    for (const file of UPDATE_MODULES()) {
      expect(stripComments(file.content), file.path).not.toMatch(
        /\beval\s*\(|new\s+Function\s*\(|["']node:vm["']|from\s+["']vm["']|child_process/,
      );
    }
  });
});

describe("scripturile de actualizare", () => {
  const SCRIPTS = ["scripts/update.sh", "scripts/release-pack.sh"];

  it("nu cheamă rețeaua", () => {
    for (const path of SCRIPTS) {
      const code = read(path).replace(/^\s*#.*$/gm, "");
      expect(code, path).not.toMatch(
        /(?<![\p{L}\w])(curl|wget|nc|ncat|scp|ssh|rsync|ftp)(?![\p{L}\w])/u,
      );
      expect(code, path).not.toMatch(/docker\s+(pull|push|login)|compose\s+(pull|push)/);
    }
  });

  it("`grep -q` nu primește ieșirea unei comenzi, `printf` sau `echo` printr-o conductă (cursă SIGPIPE sub pipefail)", () => {
    // `grep -q` iese la prima potrivire; un producător care scrie linie cu linie (docker compose) primește SIGPIPE, iar
    // `set -o pipefail` face conducta să pară căzută deși linia exista. Ieșirea se captează întâi, apoi se caută în ea.
    const offenders = walk(join(root, "scripts"))
      .filter((source) => source.path.endsWith(".sh"))
      .flatMap((source) =>
        source.content
          .split("\n")
          .map((line, index) => ({ path: source.path, line: index + 1, text: line }))
          .filter(({ text }) => !/^\s*#/.test(text))
          .filter(({ text }) =>
            /\b(compose|docker|printf|echo)\b[^|]*\|\s*grep\s+-[a-z]*q/.test(text),
          ),
      )
      .map(({ path, line }) => `${path}:${line}`);
    expect(offenders).toEqual([]);
  });

  it("update.sh nu construiește imagini (release-pack.sh le construiește, la producător)", () => {
    for (const path of ["scripts/update.sh"]) {
      const code = read(path).replace(/^\s*#.*$/gm, "");
      expect(code, path).not.toMatch(/docker\s+build|compose\s+[^\n]*\bbuild\b|buildx/);
    }
  });

  it("update.sh nu scrie în .env", () => {
    const code = read("scripts/update.sh").replace(/^\s*#.*$/gm, "");
    expect(code).not.toMatch(/>>?\s*"?\$\{?ENV_FILE/);
    expect(code).not.toMatch(/(cp|mv|rm|sed\s+-i|tee)\s+[^\n|;]*"?\$\{?ENV_FILE/);
  });
});

describe("ecranele «Sistem» nu primesc fișiere și nu scriu pe disc", () => {
  const WRITES =
    /\b(writeFile|writeFileSync|appendFile|appendFileSync|createWriteStream|mkdir|mkdirSync|rm|rmSync|unlink|unlinkSync|rename|renameSync|copyFile|copyFileSync|cp|cpSync|rmdir|rmdirSync|symlink|symlinkSync|truncate)\s*\(/;

  it("nicio rută sau acțiune nu primește fișiere și nu scrie pe disc", () => {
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
