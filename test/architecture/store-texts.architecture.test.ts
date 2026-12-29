/**
 * Textele magazinului se citesc în momentul folosirii (mini-faza `editor-magazin`): un text citit o singură dată, la
 * încărcarea modulului (`const titlu = m.x`, `export const metadata = { title: m.x }`, `{ error: m.x }` într-o schemă), ar
 * rămâne cel din cod și după ce administratorul îl schimbă.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { isEditableTextPath } from "../../apps/web/src/messages/editable/live";
import { storeTexts } from "../../apps/web/src/messages/store-ro";

const root = fileURLToPath(new URL("../..", import.meta.url));
const source = join(root, "apps/web/src");

/** Apelurile și numele care dau rădăcina mesajelor. */
const ROOT_CALLS = new Set(["getMessages", "getStoreMessages"]);
const ROOT_NAMES = new Set(["ro", "storeRo"]);

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.tsx?$/.test(name) && !/\.(test|e2e)\.tsx?$/.test(name)) out.push(full);
  }
  return out;
}

const valueAt = (path: readonly string[]): unknown =>
  path.reduce<unknown>(
    (value, key) =>
      value !== null && typeof value === "object"
        ? (value as Record<string, unknown>)[key]
        : undefined,
    storeTexts,
  );

/** Citirile de la nivel de modul ale unor texte ale magazinului, dintr-un fișier. */
export function findCapturedTexts(name: string, content: string): string[] {
  const file = ts.createSourceFile(name, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  /** Nume care țin o parte din mesaje → calea ei. */
  const bound = new Map<string, readonly string[]>();
  const problems: string[] = [];

  const unwrap = (node: ts.Expression): ts.Expression =>
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isNonNullExpression(node) ||
    ts.isSatisfiesExpression(node)
      ? unwrap(node.expression)
      : node;

  /** Calea din mesaje a unei expresii (`m.cart.title`), sau `null` dacă nu pleacă de la mesaje. */
  const pathOf = (expression: ts.Expression): readonly string[] | null => {
    const node = unwrap(expression);
    if (ts.isIdentifier(node)) {
      return bound.get(node.text) ?? (ROOT_NAMES.has(node.text) ? [] : null);
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      return ROOT_CALLS.has(node.expression.text) ? [] : null;
    }
    if (ts.isPropertyAccessExpression(node)) {
      const base = pathOf(node.expression);
      return base ? [...base, node.name.text] : null;
    }
    if (ts.isElementAccessExpression(node)) {
      const base = pathOf(node.expression);
      const key = node.argumentExpression;
      if (!base) return null;
      return [...base, ts.isStringLiteralLike(key) || ts.isNumericLiteral(key) ? key.text : "*"];
    }
    return null;
  };

  /** Toate legăturile de nume la părți de mesaje, oriunde în fișier. */
  const bind = (node: ts.Node): void => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const path = pathOf(node.initializer);
      if (path && typeof valueAt(path) === "object") bound.set(node.name.text, path);
    }
    ts.forEachChild(node, bind);
  };
  bind(file);

  const report = (node: ts.Node, what: string): void => {
    const { line } = file.getLineAndCharacterOfPosition(node.getStart());
    problems.push(`${name}:${line + 1}: ${what}`);
  };

  /** Partea aceasta a mesajelor este a magazinului (nu a administrării)? */
  const inStore = (path: readonly string[] | null): boolean =>
    path !== null && valueAt(path) !== undefined;

  const check = (node: ts.Node): void => {
    // în corpul unei funcții, textul se citește la fiecare apelare
    if (ts.isFunctionLike(node) || ts.isTypeNode(node) || ts.isImportDeclaration(node)) return;
    if (ts.isVariableDeclaration(node) && !ts.isIdentifier(node.name) && node.initializer) {
      if (inStore(pathOf(node.initializer)))
        report(node, "destructurare din mesaje la nivel de modul");
    }
    if (ts.isSpreadAssignment(node) || ts.isSpreadElement(node)) {
      if (inStore(pathOf(node.expression))) report(node, "copiere a mesajelor la nivel de modul");
    }
    if (ts.isCallExpression(node)) {
      const path = pathOf(node.expression);
      // și o metodă de listă (`m.text.map`) citește toate textele ei pe loc
      if (path && typeof valueAt(path) === "function" && isEditableTextPath(path.join("."))) {
        report(node, path.join("."));
      }
    }
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const path = pathOf(node);
      if (path) {
        const value = valueAt(path);
        const dynamic = path.includes("*");
        const captured = typeof value === "string" || (dynamic && isStorePath(path));
        if (captured && isEditableTextPath(path.join("."))) {
          report(node, path.join("."));
        }
        return;
      }
    }
    ts.forEachChild(node, check);
  };
  check(file);
  return problems;
}

/** `m.states[x]`: o cheie aleasă la nivel de modul, dintr-o parte a mesajelor magazinului. */
const isStorePath = (path: readonly string[]): boolean =>
  typeof valueAt(path.slice(0, path.indexOf("*"))) === "object";

describe("textele magazinului se citesc la folosire", () => {
  it("prinde citirile de la nivel de modul", () => {
    const sample = [
      `const m = getStoreMessages().storefront.cart;`,
      `const title = m.title;`,
      `export const metadata = { title: getMessages().storefront.cart.close };`,
      `const schema = z.string({ error: m.drawerLabel });`,
      `const { close } = m;`,
      `const all = { ...m };`,
      `const count = m.itemCount(2);`,
    ].join("\n");
    expect(findCapturedTexts("x.tsx", sample)).toHaveLength(6);
  });

  it("lasă în pace citirile din funcții și referințele la obiecte sau funcții", () => {
    const sample = [
      `const m = getStoreMessages().storefront.cart;`,
      `const remove = m.remove;`,
      `const admin = getMessages().admin.comingSoon.title;`,
      `export const label = () => m.title;`,
      `export function Cart() { return <h2 aria-label={m.close}>{m.title}</h2>; }`,
      `const schema = z.string({ error: () => m.title });`,
    ].join("\n");
    expect(findCapturedTexts("x.tsx", sample)).toEqual([]);
  });

  it("niciun fișier al aplicației nu ține un text al magazinului de la încărcare", () => {
    const problems = walk(source)
      .filter((path) => !path.includes(`${sep}messages${sep}`))
      .flatMap((path) =>
        findCapturedTexts(relative(root, path).split(sep).join("/"), readFileSync(path, "utf8")),
      );
    expect(problems).toEqual([]);
  });
});
