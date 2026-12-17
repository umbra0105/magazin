import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MAX_LISTED_FILES, verifyIntegrity } from "./integrity";

const GENERATOR = fileURLToPath(
  new URL("../../../../scripts/generate-integrity-manifest.mjs", import.meta.url),
);
const NOW = new Date("2030-01-01T10:00:00.000Z");

let root: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "integrity-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function put(path: string, content: string) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function tree() {
  put("apps/web/server.js", "console.log('server');");
  put("apps/web/.next/server/chunks/a.js", "module.exports = 1;");
  put("apps/web/.next/server/chunks/b.js", "module.exports = 2;");
  put("apps/web/.next/static/chunks/c.js", "var c = 3;");
  put("apps/web/.next/static/css/x.css", "body{}");
  // fișiere scrise la rulare sau în afara listei: nu intră
  put("apps/web/.next/cache/images/x.js", "cache");
  put("apps/web/.next/server/app/p.html", "<html></html>");
  put("extensions/ext/index.mjs", "export default 1;");
  put("storage/up.js", "upload");
}

function generate(extra: string[] = []) {
  execFileSync(
    process.execPath,
    [
      GENERATOR,
      "--root",
      root,
      "--version",
      "0.1.0",
      "--out",
      join(root, "integrity.json"),
      ...extra,
    ],
    { stdio: "pipe" },
  );
}

const check = () =>
  verifyIntegrity({ root, manifestPath: join(root, "integrity.json"), now: () => NOW });

describe("verificarea de integritate (doar avertisment)", () => {
  it("fără modificări: «ok», cu numărul de fișiere", async () => {
    tree();
    generate();
    const result = await check();
    expect(result.status).toBe("ok");
    expect(result.total).toBe(5);
    expect(result.modified).toEqual([]);
    expect(result.missing).toEqual([]);
    expect(result.added).toEqual([]);
    expect(result.checkedAt).toBe(NOW.toISOString());
  });

  it("un fișier modificat se listează", async () => {
    tree();
    generate();
    put("apps/web/.next/server/chunks/a.js", "module.exports = 'hack';");
    const result = await check();
    expect(result.status).toBe("modified");
    expect(result.modified).toEqual(["apps/web/.next/server/chunks/a.js"]);
  });

  it("un fișier lipsă se listează", async () => {
    tree();
    generate();
    unlinkSync(join(root, "apps/web/.next/static/chunks/c.js"));
    const result = await check();
    expect(result.status).toBe("modified");
    expect(result.missing).toEqual(["apps/web/.next/static/chunks/c.js"]);
  });

  it("un fișier adăugat în afara listei (în rădăcinile scanate) se listează", async () => {
    tree();
    generate();
    put("apps/web/.next/server/chunks/evil.js", "steal()");
    const result = await check();
    expect(result.status).toBe("modified");
    expect(result.added).toEqual(["apps/web/.next/server/chunks/evil.js"]);
  });

  it("fișierele scrise la rulare, extensiile, storage și cache NU declanșează nimic", async () => {
    tree();
    generate();
    put("apps/web/.next/cache/images/y.js", "alt cache");
    put("apps/web/.next/server/app/q.html", "<html>alt</html>");
    put("extensions/ext/index.mjs", "export default 2;");
    put("storage/up2.js", "alt upload");
    put(".env", "SECRET=1");
    expect((await check()).status).toBe("ok");
  });

  it("manifestul lipsește: avertisment (nu eroare), fără listă", async () => {
    tree();
    const result = await check();
    expect(result.status).toBe("manifest_missing");
    expect(result.total).toBe(0);
  });

  it("manifest stricat: «error», nu aruncă", async () => {
    tree();
    writeFileSync(join(root, "integrity.json"), "{nu e json");
    const result = await check();
    expect(result.status).toBe("error");
  });

  it("un manifest cu o cale care iese din rădăcină e respins, nu se citește nimic din afară", async () => {
    tree();
    writeFileSync(
      join(root, "integrity.json"),
      JSON.stringify({
        version: 1,
        generatedAt: NOW.toISOString(),
        appVersion: "0.1.0",
        rules: { roots: ["apps"], extensions: [".js"], excludeDirs: [] },
        files: { "../secret.js": "0".repeat(64) },
      }),
    );
    const result = await check();
    expect(result.status).toBe("error");
  });

  it("lista fișierelor modificate are plafon, cu indicatorul «truncated»", async () => {
    tree();
    for (let i = 0; i < MAX_LISTED_FILES + 20; i += 1)
      put(`apps/web/.next/server/chunks/m${i}.js`, `v${i}`);
    generate();
    for (let i = 0; i < MAX_LISTED_FILES + 20; i += 1)
      put(`apps/web/.next/server/chunks/m${i}.js`, `w${i}`);
    const result = await check();
    expect(result.status).toBe("modified");
    expect(result.modified).toHaveLength(MAX_LISTED_FILES);
    expect(result.truncated).toBe(true);
  });

  it("nu aruncă niciodată, nici când rădăcina nu există", async () => {
    const result = await verifyIntegrity({
      root: join(root, "nu-exista"),
      manifestPath: join(root, "nu-exista", "integrity.json"),
      now: () => NOW,
    });
    expect(result.status).toBe("manifest_missing");
  });
});

describe("generatorul de manifest (scripts/generate-integrity-manifest.mjs)", () => {
  it("scrie sume SHA-256 pentru fișierele de cod din rădăcinile cunoscute, în ordine stabilă", () => {
    tree();
    generate();
    const first = JSON.parse(
      execFileSync(process.execPath, [
        "-e",
        `process.stdout.write(require("fs").readFileSync(${JSON.stringify(join(root, "integrity.json"))}, "utf8"))`,
      ]).toString(),
    ) as { files: Record<string, string>; appVersion: string };
    expect(Object.keys(first.files)).toEqual([...Object.keys(first.files)].sort());
    expect(first.appVersion).toBe("0.1.0");
    expect(Object.values(first.files).every((sum) => /^[0-9a-f]{64}$/.test(sum))).toBe(true);
    expect(Object.keys(first.files)).not.toContain("storage/up.js");
    expect(Object.keys(first.files)).not.toContain("extensions/ext/index.mjs");
    expect(Object.keys(first.files).some((path) => path.includes("/cache/"))).toBe(false);
  });
});
