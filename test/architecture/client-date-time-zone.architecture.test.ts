import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * O componentă de client se randează și pe server. O dată scrisă fără `timeZone` iese în fusul serverului (UTC pe VPS) și, la
 * hidratare, în al browserului: textele diferă și React dă eroarea #418 (mini-faza `finisaje-e`: lista «Produse» și
 * «Actualizări»). Fusul vine din `regional.timezone`, ca prop.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const DIRS = ["apps/web/src", "packages/ui/src"];
const DATE_METHODS = new Set(["toLocaleDateString", "toLocaleTimeString"]);
/** Părțile unei date în fusul procesului; pe `new Date(…)` direct în componentă diferă la fel (variantele UTC sunt în regulă). */
const LOCAL_PARTS = new Set(["getFullYear", "getMonth", "getDate", "getDay", "getHours"]);

export function findDatesWithoutTimeZone(path: string, content: string): string[] {
  const source = ts.createSourceFile(
    path,
    content,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const first = source.statements[0];
  const client =
    !!first &&
    ts.isExpressionStatement(first) &&
    ts.isStringLiteral(first.expression) &&
    first.expression.text === "use client";
  if (!client) return [];
  const found: string[] = [];
  const report = (node: ts.Node): void => {
    const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
    found.push(`${path}:${line}: dată fără timeZone într-o componentă de client`);
  };
  const zoned = (args: ts.NodeArray<ts.Expression> | undefined): boolean =>
    !!args?.[1] && /\btimeZone\b/.test(args[1].getText(source));
  const visit = (node: ts.Node): void => {
    if (ts.isNewExpression(node) || ts.isCallExpression(node)) {
      const callee = node.expression;
      if (callee.getText(source) === "Intl.DateTimeFormat") {
        if (!zoned(node.arguments)) report(node);
      } else if (ts.isPropertyAccessExpression(callee)) {
        const method = callee.name.text;
        const onDate =
          ts.isNewExpression(callee.expression) &&
          callee.expression.expression.getText(source) === "Date";
        if (DATE_METHODS.has(method) || (method === "toLocaleString" && onDate)) {
          if (!zoned(node.arguments)) report(node);
        } else if (onDate && LOCAL_PARTS.has(method)) {
          report(node);
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    return /\.tsx?$/.test(name) && !/\.(test|e2e)\.tsx?$/.test(name) ? [full] : [];
  });
}

describe("datele din componentele de client au fusul orar scris", () => {
  it("nicio componentă de client nu scrie o dată fără timeZone", () => {
    const files = DIRS.flatMap((dir) => sources(join(root, dir)));
    expect(files.length).toBeGreaterThan(400);
    expect(
      files.flatMap((full) =>
        findDatesWithoutTimeZone(
          relative(root, full).replaceAll("\\", "/"),
          readFileSync(full, "utf8"),
        ),
      ),
    ).toEqual([]);
  });

  it.each([
    ['new Intl.DateTimeFormat(locale, { dateStyle: "short" }).format(d)', 1],
    ['new Intl.DateTimeFormat(locale, { dateStyle: "short", timeZone }).format(d)', 0],
    ['new Date(iso).toLocaleString("ro-RO")', 1],
    ['new Date(iso).toLocaleString("ro-RO", { timeZone })', 0],
    ["d.toLocaleDateString(locale)", 1],
    ['count.toLocaleString("ro-RO")', 0],
    ["new Date().getFullYear()", 1],
    ["new Date().getUTCFullYear()", 0],
  ])("%s → %i", (code, expected) => {
    const client = `"use client";\nexport const x = () => ${code};`;
    expect(findDatesWithoutTimeZone("a.tsx", client)).toHaveLength(expected);
    expect(findDatesWithoutTimeZone("a.tsx", `export const x = () => ${code};`)).toEqual([]);
  });
});
