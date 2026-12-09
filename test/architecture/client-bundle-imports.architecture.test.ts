import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Test de arhitectură (17b): o componentă de browser (`"use client"`) nu importă VALORI din `@ecom/core` sau din rădăcina
 * `@ecom/shared` (care trag după ele baza de date, Redis și `node:*` în bundle-ul de browser: build-ul pică sau rămâne fără
 * memorie). Importurile `import type` sunt în regulă (se șterg la compilare). Valorile se iau din subcăile `@ecom/shared/...`.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const FORBIDDEN =
  /^\s*import\s+(?!type\b)(?:[^"';]*?)\s+from\s+["'](@ecom\/core|@ecom\/shared)["']/gm;

/** Importurile în care TOATE specificatoarele sunt `type X` sunt tot de tip; se acceptă. */
function isTypeOnly(statement: string): boolean {
  const inside = /\{([^}]*)\}/.exec(statement)?.[1];
  if (inside === undefined) return false;
  const names = inside
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
  return names.length > 0 && names.every((name) => name.startsWith("type "));
}

export function findClientValueImports(
  files: readonly { path: string; content: string }[],
): string[] {
  const problems: string[] = [];
  for (const file of files) {
    if (!/^\s*["']use client["']/.test(file.content)) continue;
    for (const match of file.content.matchAll(FORBIDDEN)) {
      if (!isTypeOnly(match[0]))
        problems.push(
          `${file.path}: valoare importată din ${match[1]} într-o componentă de browser`,
        );
    }
  }
  return problems;
}

function walk(dir: string, out: { path: string; content: string }[]): void {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(name) && !/\.test\./.test(name)) {
      out.push({
        path: relative(root, full).split(sep).join("/"),
        content: readFileSync(full, "utf8"),
      });
    }
  }
}

describe("componentele de browser nu importă valori din nucleu", () => {
  it("codul real respectă regula", () => {
    const files: { path: string; content: string }[] = [];
    walk(join(root, "apps/web/src"), files);
    expect(findClientValueImports(files)).toEqual([]);
  });

  it("prinde o valoare importată din @ecom/core, nu și un import de tip", () => {
    const bad = `"use client";\nimport { REVIEW_SORTS } from "@ecom/core";\n`;
    const typeOnly = `"use client";\nimport type { ReviewStatus } from "@ecom/core";\nimport { type A, type B } from "@ecom/core";\n`;
    const server = `import { REVIEW_SORTS } from "@ecom/core";\n`;
    expect(findClientValueImports([{ path: "a.tsx", content: bad }])).toHaveLength(1);
    expect(findClientValueImports([{ path: "b.tsx", content: typeOnly }])).toEqual([]);
    expect(findClientValueImports([{ path: "c.tsx", content: server }])).toEqual([]);
  });
});
