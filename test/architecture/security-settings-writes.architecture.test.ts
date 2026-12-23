import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { SECURITY_SETTING_GROUPS } from "../../packages/core/src/settings/registry";

/**
 * Cheile de securitate se scriu doar prin `AdminWrites.updateSetting`, care cere `settings.security.write` (Faza 18a,
 * C-41). O cale nouă de scriere a setărilor ar ocoli verificarea: de aceea fișierele care scriu setări sunt puține, numite
 * aici, iar cele din afara serviciului de scrieri nu pomenesc nicio cheie de securitate.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const SOURCE_DIRS = [
  "apps/web/src",
  "packages/core/src",
  "packages/jobs/src",
  "packages/integrations/src",
];

/** Poarta: verifică permisiunea. */
const GATE = "packages/core/src/admin/admin-writes.ts";
/** Scriu setări, dar niciodată chei de securitate: magazinul lor, seed-urile și citirea stocului. */
const OTHER_WRITERS = [
  "packages/core/src/settings/prisma-store.ts",
  "packages/core/src/seed/base-seed.ts",
  "packages/core/src/loyalty/store-loyalty.ts",
  "packages/core/src/vouchers/store-vouchers.ts",
  // citirea stocului din Oblio: scrie doar rânduri de stare `stockState.oblio.*` (ultima citire; modul DEMO, doar în dezvoltare)
  "packages/core/src/inventory/oblio-stock-state.ts",
  "packages/core/src/invoicing/oblio-stock-runtime.ts",
  // starea asistentului /install (Faza 18c): scrie doar chei de sistem `install.*` (tipul nu permite altele)
  "packages/core/src/install/state.ts",
  // starea checklistului «Primii pași» (Faza 18d): scrie doar chei de sistem `onboarding.*`, doar Owner, cu audit
  "packages/core/src/onboarding/state.ts",
  // starea sistemului (Faza 19): scrie doar chei de sistem `system.*` (versiune, istoric, cursor, integritate, mod sigur), cu audit
  "packages/core/src/system/state.ts",
];

const WRITE =
  /\.setting\.(upsert|create|createMany|update|updateMany|delete|deleteMany)\b|[sS]ettings(\(\))?\s*\.\s*set\(|\b(insert\s+into|update)\s+setting\b/;
const SECURITY_KEY = new RegExp(`["'\`](${[...SECURITY_SETTING_GROUPS].join("|")})\\.[a-zA-Z]`);

export interface SourceFile {
  path: string;
  content: string;
}

const stripComments = (content: string): string =>
  content.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

export function findSettingWriteViolations(files: readonly SourceFile[]): string[] {
  const violations: string[] = [];
  for (const { path, content } of files) {
    const code = stripComments(content);
    if (path === GATE || !WRITE.test(code)) continue;
    if (!OTHER_WRITERS.includes(path)) {
      violations.push(`${path}: scrie setări în afara serviciului de scrieri`);
    } else if (SECURITY_KEY.test(code)) {
      violations.push(`${path}: scrie setări și pomenește o cheie de securitate`);
    }
  }
  return violations;
}

function sources(dir: string): SourceFile[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return name === "test-utils" ? [] : sources(full);
    if (!/\.tsx?$/.test(name) || /\.(test|e2e)\.tsx?$/.test(name)) return [];
    return [
      { path: relative(root, full).replaceAll("\\", "/"), content: readFileSync(full, "utf8") },
    ];
  });
}

describe("scrierile de setări trec prin poarta cu permisiune", () => {
  const files = SOURCE_DIRS.flatMap((dir) => sources(join(root, dir)));

  it("nu există altă cale de scriere a cheilor de securitate", () => {
    expect(findSettingWriteViolations(files)).toEqual([]);
  });

  it("garda nu trece pe gol: fișierele numite chiar scriu setări, iar poarta verifică permisiunea", () => {
    for (const path of [GATE, ...OTHER_WRITERS]) {
      const file = files.find((entry) => entry.path === path);
      expect(file, path).toBeDefined();
      expect(WRITE.test(stripComments(file!.content)), path).toBe(true);
    }
    expect(files.find((entry) => entry.path === GATE)!.content).toContain(
      'can?.("settings.security.write")',
    );
  });

  it("prinde o cale nouă și o cheie de securitate într-un scriitor admis", () => {
    expect(
      findSettingWriteViolations([
        { path: "apps/web/src/lib/x.ts", content: "getSettings().set(key, value);" },
        { path: "apps/web/src/lib/y.ts", content: "await db.setting.update({});" },
        {
          path: "packages/core/src/inventory/oblio-stock-state.ts",
          content: 'settings.set("auth.trustedProxyHops", 1);',
        },
      ]),
    ).toHaveLength(3);
  });
});
