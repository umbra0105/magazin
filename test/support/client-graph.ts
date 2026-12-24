/** Graful de importuri al aplicației web: ce module ajung în pachetul din browser. */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const root = fileURLToPath(new URL("../../", import.meta.url));
export const webSrc = join(root, "apps/web/src");

export function walk(path: string, out: string[] = []): string[] {
  if (!existsSync(path)) return out;
  if (statSync(path).isFile()) {
    out.push(path);
    return out;
  }
  for (const name of readdirSync(path)) walk(join(path, name), out);
  return out;
}

export const isSource = (file: string): boolean =>
  /\.tsx?$/.test(file) && !/\.(test|e2e)\.tsx?$/.test(file);

interface ModuleInfo {
  directive: "client" | "server" | null;
  imports: string[];
}

/** Importurile care rămân după compilare: cele doar de tipuri dispar. */
export function analyze(content: string): ModuleInfo {
  const file = ts.createSourceFile(
    "m.tsx",
    content,
    ts.ScriptTarget.Latest,
    true,
    ts.ScriptKind.TSX,
  );
  const first = file.statements[0];
  const text =
    first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression)
      ? first.expression.text
      : "";
  const directive = text === "use client" ? "client" : text === "use server" ? "server" : null;
  const imports: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const clause = node.importClause;
      const named = clause?.namedBindings;
      const onlyTypes =
        clause !== undefined &&
        (clause.isTypeOnly ||
          (clause.name === undefined &&
            named !== undefined &&
            ts.isNamedImports(named) &&
            named.elements.every((element) => element.isTypeOnly)));
      if (!onlyTypes) imports.push(node.moduleSpecifier.text);
    } else if (
      ts.isExportDeclaration(node) &&
      !node.isTypeOnly &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      imports.push(node.moduleSpecifier.text);
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      imports.push(node.arguments[0].text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return { directive, imports };
}

function resolveImport(from: string, request: string): string | null {
  let base: string;
  if (request.startsWith("@/")) base = join(webSrc, request.slice(2));
  else if (request.startsWith(".")) base = resolve(dirname(from), request);
  else return null;
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
  ];
  return candidates.find((c) => existsSync(c) && statSync(c).isFile()) ?? null;
}

export interface ClientModule {
  /** Lanțul de importuri prin care modulul ajunge în browser. */
  chain: string;
  /** Importurile de pachete (care nu se rezolvă în aplicație). */
  packages: string[];
}

/** Modulele din pachetul de browser pornind de la fișierele date: cele «use client» și tot ce importă ele. */
export function clientModules(entries: readonly string[]): Map<string, ClientModule> {
  const found = new Map<string, ClientModule>();
  const seen = new Set<string>();
  const visit = (file: string, inClient: boolean, chain: string) => {
    const info = analyze(readFileSync(file, "utf8"));
    // o acțiune de server importată de client e doar o referință, nu intră în pachet
    if (inClient && info.directive === "server") return;
    const client = inClient || info.directive === "client";
    const key = `${client ? "c" : "s"}:${file}`;
    if (seen.has(key)) return;
    seen.add(key);
    const name = relative(root, file).split(sep).join("/");
    const path = chain ? `${chain} → ${name}` : name;
    if (client && !found.has(name)) {
      const packages = info.imports.filter((i) => !i.startsWith(".") && !i.startsWith("@/"));
      found.set(name, { chain: path, packages });
    }
    for (const request of info.imports) {
      const target = resolveImport(file, request);
      if (target && /\.tsx?$/.test(target)) visit(target, client, client ? path : name);
    }
  };
  for (const entry of entries) {
    for (const file of walk(join(webSrc, entry))) if (isSource(file)) visit(file, false, "");
  }
  return found;
}
