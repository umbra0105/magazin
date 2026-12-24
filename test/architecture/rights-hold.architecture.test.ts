import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * `holdRights` e opțională în `createWithPermission` doar pentru teste. În aplicație, fiecare `createWithPermission` o dă:
 * fără ea, o scriere de bani sau de prețuri s-ar termina și după retragerea accesului (Faza 22, A2).
 */
const root = fileURLToPath(new URL("../../", import.meta.url));

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".next")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|spec|e2e)\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

/** Fișierele care creează `withPermission` fără `holdRights`. */
export function missingRightsHold(files: readonly { path: string; content: string }[]): string[] {
  return files
    .filter(({ content }) => {
      const calls = content.split(/\bcreateWithPermission\(\s*\{/).slice(1);
      return calls.some(
        (rest) => !/^[\s\S]*?\n {2}holdRights\b/.test(rest.split("\n});")[0] ?? ""),
      );
    })
    .map(({ path }) => path);
}

describe("drepturile recitite la scrierile sensibile sunt legate în aplicație", () => {
  it("recunoaște un apel fără holdRights", () => {
    const bad = "export const w = createWithPermission({\n  getSubject,\n});\n";
    const good = "export const w = createWithPermission({\n  getSubject,\n  holdRights,\n});\n";
    expect(missingRightsHold([{ path: "a.ts", content: bad }])).toEqual(["a.ts"]);
    expect(missingRightsHold([{ path: "b.ts", content: good }])).toEqual([]);
  });

  it("fiecare createWithPermission din aplicație dă holdRights", () => {
    const files = walk(join(root, "apps/web/src")).map((full) => ({
      path: relative(root, full).split(sep).join("/"),
      content: readFileSync(full, "utf8").replace(/\r\n/g, "\n"),
    }));
    const using = files.filter((f) => /\bcreateWithPermission\(\s*\{/.test(f.content));
    expect(using.map((f) => f.path)).toContain("apps/web/src/lib/session.ts");
    expect(missingRightsHold(files)).toEqual([]);
  });
});
