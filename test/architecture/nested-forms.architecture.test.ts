import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Un `<form>` în alt `<form>` e HTML nevalid: la încărcarea directă, browserul aruncă formularul din interior, iar React dă
 * eroarea de hidratare #418 (mini-faza `finisaje-e`: previzualizarea vitrinei, cu formularele de căutare din antet, stătea în
 * formularul pasului «Aspect» din asistent). Imbricarea de obicei nu se vede în fișier, ci prin componente: se urmăresc după
 * nume componentele care desenează un formular, oricât de adânc. Nu se numără ce nu se randează pe server: conținutul unui
 * `Dialog` / `BottomSheet` (se desenează doar deschis, după un clic) și al unui portal.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const DIRS = ["apps/web/src", "packages/ui/src"];

export interface SourceFile {
  path: string;
  content: string;
}

interface Component {
  hasForm: boolean;
  uses: Set<string>;
}

const parse = ({ path, content }: SourceFile) =>
  ts.createSourceFile(path, content, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);

const tagName = (node: ts.Node, source: ts.SourceFile): string | null =>
  ts.isJsxElement(node)
    ? node.openingElement.tagName.getText(source)
    : ts.isJsxSelfClosingElement(node)
      ? node.tagName.getText(source)
      : null;

const CLIENT_ONLY_TAGS = new Set(["Dialog", "BottomSheet"]);
const PORTALS = new Set(["adminPortal", "createPortal"]);

/** Parcurge ce ajunge în HTML-ul de la server: fără conținutul dialogurilor închise și al portalurilor. */
function walk(node: ts.Node, source: ts.SourceFile, visit: (node: ts.Node) => void): void {
  if (CLIENT_ONLY_TAGS.has(tagName(node, source) ?? "")) return;
  if (ts.isCallExpression(node) && PORTALS.has(node.expression.getText(source))) return;
  visit(node);
  ts.forEachChild(node, (child) => walk(child, source, visit));
}

/** Componentele declarate la nivelul de sus al fișierelor, după nume (nume egale se adună: mai bine o alarmă în plus). */
function components(sources: readonly ts.SourceFile[]): Map<string, Component> {
  const found = new Map<string, Component>();
  const add = (name: string, body: ts.Node, source: ts.SourceFile) => {
    if (!/^[A-Z]/.test(name)) return;
    const entry = found.get(name) ?? { hasForm: false, uses: new Set<string>() };
    walk(body, source, (node) => {
      const tag = tagName(node, source);
      if (tag === "form") entry.hasForm = true;
      else if (tag && /^[A-Z]/.test(tag)) entry.uses.add(tag);
    });
    found.set(name, entry);
  };
  for (const source of sources) {
    for (const statement of source.statements) {
      if (ts.isFunctionDeclaration(statement) && statement.name) {
        add(statement.name.text, statement, source);
      } else if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (ts.isIdentifier(declaration.name) && declaration.initializer) {
            add(declaration.name.text, declaration.initializer, source);
          }
        }
      }
    }
  }
  return found;
}

export function findNestedForms(files: readonly SourceFile[]): string[] {
  const sources = files.map(parse);
  const all = components(sources);
  const withForm = new Set([...all].filter(([, c]) => c.hasForm).map(([name]) => name));
  for (let grown = true; grown;) {
    grown = false;
    for (const [name, component] of all) {
      if (withForm.has(name) || ![...component.uses].some((used) => withForm.has(used))) continue;
      withForm.add(name);
      grown = true;
    }
  }
  return sources.flatMap((source) => {
    const found: string[] = [];
    walk(source, source, (form) => {
      if (tagName(form, source) !== "form") return;
      ts.forEachChild(form, (child) =>
        walk(child, source, (node) => {
          const tag = tagName(node, source);
          if (!tag || (tag !== "form" && !withForm.has(tag))) return;
          const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
          found.push(`${source.fileName}:${line}: <${tag}> într-un <form>`);
        }),
      );
    });
    return found;
  });
}

function sources(dir: string): SourceFile[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    if (!/\.tsx$/.test(name) || /\.(test|e2e)\.tsx$/.test(name)) return [];
    return [
      { path: relative(root, full).replaceAll("\\", "/"), content: readFileSync(full, "utf8") },
    ];
  });
}

describe("niciun formular în alt formular", () => {
  it("nici direct, nici prin componente", () => {
    const files = DIRS.flatMap((dir) => sources(join(root, dir)));
    expect(files.length).toBeGreaterThan(400);
    expect(findNestedForms(files)).toEqual([]);
  });

  it("prinde imbricarea directă și pe cea prin componente, nu și formularele alăturate", () => {
    const check = (content: string) => findNestedForms([{ path: "a.tsx", content }]).length;
    const search = "function Search() { return <form />; }\n";
    const header = "const Header = () => <div><Search /></div>;\n";
    expect(check("export const X = () => <form><form /></form>;")).toBe(1);
    expect(check(`${search}${header}export const X = () => <form><Header /></form>;`)).toBe(1);
    expect(check(`${search}${header}export const X = () => <div><form /><Header /></div>;`)).toBe(
      0,
    );
    // dialogul se desenează doar deschis, iar portalul nu se randează pe server
    expect(check(`${search}export const X = () => <form><Dialog><Search /></Dialog></form>;`)).toBe(
      0,
    );
    expect(
      check(`${search}export const X = () => <form>{createPortal(<Search />, b)}</form>;`),
    ).toBe(0);
  });
});
