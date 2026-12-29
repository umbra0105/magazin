/**
 * Un text văzut de client în magazin vine din registrul editabil (mini-faza `editor-magazin`), nu e scris în pagină:
 * altfel administratorul nu îl poate schimba. Excepțiile sunt lista de mai jos, fiecare cu motivul ei.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));

/** Ce ajunge la client: paginile magazinului, componentele lor, temele și rutele pe care le deschide browserul lui. */
const SURFACE = [
  "apps/web/src/app/(storefront)",
  "apps/web/src/app/(checkout)",
  "apps/web/src/app/(oferta)",
  "apps/web/src/app/(auth)",
  "apps/web/src/app/not-found.tsx",
  "apps/web/src/app/error.tsx",
  "apps/web/src/app/global-error.tsx",
  "apps/web/src/app/api/account",
  "apps/web/src/app/api/back-in-stock",
  "apps/web/src/app/api/contact",
  "apps/web/src/app/api/cont",
  "apps/web/src/app/api/newsletter",
  "apps/web/src/app/api/search",
  "apps/web/src/components/storefront",
  "apps/web/src/components/auth",
  "apps/web/src/themes",
];

/** Excepțiile scrise: textul exact, într-un fișier anume. */
export const EXCEPTIONS: readonly { file: string; text: string; why: string }[] = [
  {
    file: "apps/web/src/app/(storefront)/plata-demo/[paymentRef]/page.tsx",
    text: "DEMO ·",
    why: "pagina plății simulate, care există doar cu furnizorul de probă",
  },
];

/** Atributele care se văd sau se aud. */
const VISIBLE = new Set([
  "alt",
  "title",
  "label",
  "placeholder",
  "hint",
  "description",
  "aria-label",
  "aria-description",
  "aria-roledescription",
  "closeLabel",
  "openLabel",
  "allLabel",
  "emptyText",
]);

const WORD = /\p{L}{2,}/u;
const ROMANIAN = /[ăâîșțĂÂÎȘȚ]/;
const LOG_CALL = /getLogger|logger|console\./;

function walk(path: string, out: string[] = []): string[] {
  let stats;
  try {
    stats = statSync(path);
  } catch {
    return out;
  }
  if (stats.isDirectory()) {
    for (const name of readdirSync(path)) walk(join(path, name), out);
  } else if (/\.tsx?$/.test(path) && !/\.(test|e2e|fixtures)\.tsx?$/.test(basename(path))) {
    out.push(path);
  }
  return out;
}

const literalText = (node: ts.Node): string | null => {
  if (ts.isStringLiteralLike(node)) return node.text;
  if (ts.isTemplateExpression(node)) {
    return [node.head.text, ...node.templateSpans.map((span) => span.literal.text)].join(" ");
  }
  return null;
};

export function findHardcodedTexts(
  name: string,
  content: string,
): { line: number; text: string }[] {
  const kind = name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const file = ts.createSourceFile(name, content, ts.ScriptTarget.Latest, true, kind);
  const found = new Map<number, string>();
  const report = (node: ts.Node, text: string): void => {
    found.set(node.getStart(), text.trim());
  };

  /** Șirurile care pot ajunge pe ecran dintr-o expresie din pagină. */
  const shown = (node: ts.Expression): void => {
    const text = literalText(node);
    if (text !== null) {
      if (WORD.test(text)) report(node, text);
    } else if (ts.isConditionalExpression(node)) {
      shown(node.whenTrue);
      shown(node.whenFalse);
    } else if (ts.isBinaryExpression(node)) {
      const operator = node.operatorToken.kind;
      if (operator === ts.SyntaxKind.AmpersandAmpersandToken) shown(node.right);
      else if (
        operator === ts.SyntaxKind.PlusToken ||
        operator === ts.SyntaxKind.BarBarToken ||
        operator === ts.SyntaxKind.QuestionQuestionToken
      ) {
        shown(node.left);
        shown(node.right);
      }
    } else if (ts.isParenthesizedExpression(node)) shown(node.expression);
  };

  const logged = (node: ts.Node): boolean => {
    for (let up = node.parent; up; up = up.parent) {
      if (ts.isCallExpression(up) && LOG_CALL.test(up.expression.getText(file))) return true;
    }
    return false;
  };

  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node) && WORD.test(node.text)) report(node, node.text);
    if (
      ts.isJsxExpression(node) &&
      node.expression &&
      (ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent))
    ) {
      shown(node.expression);
    }
    if (ts.isJsxAttribute(node) && VISIBLE.has(node.name.getText(file)) && node.initializer) {
      if (ts.isStringLiteral(node.initializer)) shown(node.initializer);
      else if (ts.isJsxExpression(node.initializer) && node.initializer.expression) {
        shown(node.initializer.expression);
      }
    }
    // oriunde în cod: un text cu diacritice e un text în română, scris pentru cineva
    const text = ts.isJsxText(node) ? null : literalText(node);
    if (text !== null && ROMANIAN.test(text) && !logged(node)) report(node, text);
    ts.forEachChild(node, visit);
  };
  visit(file);
  return [...found].map(([position, text]) => ({
    line: file.getLineAndCharacterOfPosition(position).line + 1,
    text,
  }));
}

const surface = SURFACE.flatMap((path) => walk(join(root, path))).map((path) => ({
  name: relative(root, path).split(sep).join("/"),
  content: readFileSync(path, "utf8"),
}));

describe("textele magazinului vin din registrul editabil", () => {
  it("prinde textele scrise în pagină, în atribute și în răspunsuri", () => {
    const sample = [
      `export function A({ ok }: { ok: boolean }) {`,
      `  return <p title="Detalii">Salut{ok ? "Gata" : null}<img alt={"Poza"} /></p>;`,
      `}`,
      `export const answer = () => new Response("Autentificare necesară");`,
    ].join("\n");
    expect(findHardcodedTexts("x.tsx", sample).map((one) => one.text)).toEqual([
      "Detalii",
      "Salut",
      "Gata",
      "Poza",
      "Autentificare necesară",
    ]);
  });

  it("lasă în pace mesajele din registru, clasele, adresele și jurnalul", () => {
    const sample = [
      `export function A() {`,
      `  getLogger().error({}, "descărcarea a eșuat");`,
      `  return <p className="text-body" title={m.title} data-kind="card">{m.text} · {count}</p>;`,
      `}`,
    ].join("\n");
    expect(findHardcodedTexts("x.tsx", sample)).toEqual([]);
  });

  it("are de unde citi", () => {
    expect(surface.length).toBeGreaterThan(100);
  });

  it("niciun fișier al magazinului nu are texte scrise în el, în afara excepțiilor", () => {
    const problems = surface.flatMap(({ name, content }) =>
      findHardcodedTexts(name, content)
        .filter(({ text }) => !EXCEPTIONS.some((one) => one.file === name && one.text === text))
        .map(({ line, text }) => `${name}:${line}: ${text}`),
    );
    expect(problems).toEqual([]);
  });

  it("fiecare excepție mai există", () => {
    for (const exception of EXCEPTIONS) {
      const file = surface.find((one) => one.name === exception.file);
      expect(file && findHardcodedTexts(file.name, file.content).map((one) => one.text)).toContain(
        exception.text,
      );
    }
  });
});
