/**
 * Un text din `packages/*` nu ajunge la client decât prin registrul editabil (mini-faza `corectie-texte`). Din nucleu, un text
 * poate ajunge pe ecranul magazinului în trei feluri, și fiecare are regula lui:
 *
 *  1. ca mesaj al unei erori (`.message`, `.details`, `error.fields`): codul de server al magazinului nu le citește; clientul
 *     primește codul erorii, iar textul vine din registru. Citirile rămase sunt scrise mai jos, fiecare cu motivul ei;
 *  2. ca nume de transport pus în date (`carrier`, `service`): fiecare nume scris în `packages/*` e în lista de mai jos;
 *  3. ca bucată de text compusă în pagină (`pluralRo(n, "punct", …)`): cuvintele stau în registru.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));
const source = join(root, "apps/web/src");

/** De unde pleacă magazinul; restul fișierelor lui se află din importuri. */
const ENTRIES = [
  "app/(storefront)",
  "app/(checkout)",
  "app/(oferta)",
  "app/(auth)",
  "app/not-found.tsx",
  "app/error.tsx",
  "app/global-error.tsx",
  "app/layout.tsx",
  "app/api/account",
  "app/api/back-in-stock",
  "app/api/contact",
  "app/api/cont",
  "app/api/newsletter",
  "app/api/search",
  "app/api/digital",
  "components/storefront",
  "components/auth",
  "themes",
];

/** Mesajele sunt registrul însuși, iar ecranele de administrare nu sunt văzute de client. */
const OUTSIDE = /^(messages\/|components\/admin\/|app\/\(admin\)\/)/;

/** Citirile de mesaje de eroare rămase în codul de server al magazinului. */
const ALLOWED_READS: readonly { file: string; read: string; why: string }[] = [
  {
    file: "app/(checkout)/checkout/actions.ts",
    read: "error.details",
    why: "doar căile câmpurilor greșite, ca focusul să ajungă pe primul",
  },
  {
    file: "app/(storefront)/retragere/actions.ts",
    read: "error.details",
    why: "coduri pe câmp, nu texte",
  },
  {
    file: "app/api/contact/route.ts",
    read: "error.details",
    why: "doar numele câmpurilor greșite pleacă spre formular (testul rutei)",
  },
  {
    file: "app/api/contact/route.ts",
    read: "details.fields",
    why: "doar cheile (Object.keys), nu textele (testul rutei)",
  },
  {
    file: "app/(storefront)/cont/recenzii/actions.ts",
    read: "error.fields",
    why: "coduri pe câmp (ReviewFieldError), nu texte",
  },
  {
    file: "app/(auth)/admin/invitatie/[token]/actions.ts",
    read: "error.message",
    why: "acceptarea invitației în administrare: pagină a personalului, nu a clienților",
  },
  {
    file: "lib/email.ts",
    read: "error.message",
    why: "doar în jurnal",
  },
];

/** Numele de transport scrise în `packages/*` și cum ajung ele la client. */
const SHIPPING_NAMES: readonly { file: string; names: readonly string[]; shown: string }[] = [
  {
    file: "packages/core/src/shipping/shipping-service.ts",
    names: ["Ridicare personală", "de la sediu"],
    shown: "magazinul arată textele din registru pentru ridicare (`lib/shipping-name`)",
  },
  {
    file: "packages/core/src/shipping/pallet.ts",
    names: ["Transport paletizat", "marfă grea sau voluminoasă"],
    shown: "magazinul arată textul din registru pentru transportul paletizat (`lib/shipping-name`)",
  },
  {
    file: "packages/core/src/shipping/demo-rates.ts",
    names: [
      "Curier DEMO",
      "Standard (DEMO)",
      "Marfă DEMO",
      "Transport marfă (DEMO)",
      "Easybox DEMO",
      "Locker (DEMO)",
      "Livrare standard (tarif provizoriu DEMO)",
    ],
    shown: "tarife de probă, marcate DEMO cât nu e configurat un curier: nu se pot redenumi",
  },
  {
    file: "packages/integrations/src/shipping/demo.ts",
    names: ["Standard (DEMO)", "Locker (DEMO)"],
    shown: "curierul de probă, numai în dezvoltare",
  },
];

const isSource = (path: string): boolean =>
  /\.tsx?$/.test(path) && !/\.(test|e2e|fixtures)\.tsx?$/.test(path);

function walk(path: string, out: string[] = []): string[] {
  if (!existsSync(path)) return out;
  if (statSync(path).isDirectory()) {
    for (const name of readdirSync(path)) {
      if (!["node_modules", "dist", "generated", "test-utils"].includes(name)) {
        walk(join(path, name), out);
      }
    }
  } else if (isSource(path)) {
    out.push(path);
  }
  return out;
}

const parse = (name: string, content: string): ts.SourceFile =>
  ts.createSourceFile(
    name,
    content,
    ts.ScriptTarget.Latest,
    true,
    name.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

const short = (base: string, path: string): string => relative(base, path).split(sep).join("/");

function resolveImport(from: string, specifier: string): string | null {
  const base = specifier.startsWith("@/")
    ? join(source, specifier.slice(2))
    : specifier.startsWith(".")
      ? join(dirname(from), specifier)
      : null;
  if (!base) return null;
  const candidates = [
    `${base}.ts`,
    `${base}.tsx`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
    base,
  ];
  return candidates.find((one) => existsSync(one) && statSync(one).isFile()) ?? null;
}

/** Fișierele magazinului: intrările și tot ce importă ele din aplicație. */
function storeFiles(): { name: string; content: string }[] {
  const seen = new Map<string, string>();
  const queue = ENTRIES.flatMap((entry) => walk(join(source, entry)));
  for (let at = 0; at < queue.length; at += 1) {
    const path = queue[at] as string;
    if (seen.has(path) || !isSource(path)) continue;
    const content = readFileSync(path, "utf8");
    seen.set(path, content);
    for (const statement of parse(path, content).statements) {
      if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;
      const specifier = statement.moduleSpecifier;
      if (!specifier || !ts.isStringLiteral(specifier)) continue;
      if (ts.isImportDeclaration(statement) && statement.importClause?.isTypeOnly) continue;
      const found = resolveImport(path, specifier.text);
      if (found) queue.push(found);
    }
  }
  return [...seen]
    .map(([path, content]) => ({ name: short(source, path), content }))
    .filter((file) => !OUTSIDE.test(file.name));
}

const runsInBrowser = (file: ts.SourceFile): boolean => {
  const first = file.statements[0];
  return Boolean(
    first &&
    ts.isExpressionStatement(first) &&
    ts.isStringLiteral(first.expression) &&
    first.expression.text === "use client",
  );
};

const LOG_CALL = /getLogger|logger|console\./;

/** Citirile de mesaje de eroare dintr-un fișier de server (cele din jurnal nu ajung la nimeni). */
export function findErrorReads(name: string, content: string): string[] {
  const file = parse(name, content);
  // componentele din browser primesc doar ce le-a dat serverul
  if (runsInBrowser(file)) return [];
  const found: string[] = [];
  const logged = (node: ts.Node): boolean => {
    for (let up = node.parent; up; up = up.parent) {
      if (ts.isCallExpression(up) && LOG_CALL.test(up.expression.getText(file))) return true;
    }
    return false;
  };
  const add = (node: ts.Node, owner: string, property: string): void => {
    if (!logged(node)) found.push(`${owner.replaceAll("?", "")}.${property}`);
  };
  const lastName = (node: ts.Expression): string => {
    if (ts.isParenthesizedExpression(node)) return lastName(node.expression);
    if (ts.isAsExpression(node)) return lastName(node.expression);
    if (ts.isBinaryExpression(node)) return lastName(node.left);
    if (ts.isPropertyAccessExpression(node)) return node.name.text;
    return node.getText(file);
  };
  const visit = (node: ts.Node): void => {
    if (ts.isPropertyAccessExpression(node)) {
      const property = node.name.text;
      const owner = lastName(node.expression);
      if (property === "message" || property === "details") add(node, owner, property);
      else if (property === "fields" && /^(error|err|e)$/.test(owner)) add(node, owner, property);
    }
    if (ts.isElementAccessExpression(node) && ts.isStringLiteral(node.argumentExpression)) {
      const property = node.argumentExpression.text;
      if (property === "message" || property === "details") {
        add(node, lastName(node.expression), property);
      }
    }
    if (ts.isBindingElement(node) && ts.isObjectBindingPattern(node.parent)) {
      const property = (node.propertyName ?? node.name).getText(file);
      const declaration = node.parent.parent;
      if (
        ["message", "details", "fields"].includes(property) &&
        ts.isVariableDeclaration(declaration) &&
        declaration.initializer
      ) {
        add(node, lastName(declaration.initializer), property);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** Cuvinte scrise direct într-un apel `pluralRo`. */
export function findPluralWords(name: string, content: string): string[] {
  const file = parse(name, content);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && node.expression.getText(file) === "pluralRo") {
      for (const argument of node.arguments) {
        if (ts.isStringLiteralLike(argument)) found.push(argument.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

/** Numele de transport scrise ca text într-un fișier. */
export function findShippingNames(name: string, content: string): string[] {
  const file = parse(name, content);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isPropertyAssignment(node) &&
      /^(carrier|service)$/.test(node.name.getText(file)) &&
      ts.isStringLiteralLike(node.initializer) &&
      /[A-ZĂÂÎȘȚ ]/.test(node.initializer.text)
    ) {
      found.push(node.initializer.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return found;
}

const files = storeFiles();
const packageFiles = readdirSync(join(root, "packages"))
  .flatMap((name) => walk(join(root, "packages", name, "src")))
  .map((path) => ({ name: short(root, path), content: readFileSync(path, "utf8") }));

describe("textele din packages/* ajung la client doar prin registru", () => {
  it("are de unde citi, inclusiv fișierele importate de pagini", () => {
    expect(files.length).toBeGreaterThan(250);
    expect(files.map((file) => file.name)).toContain("lib/checkout-dto.ts");
    expect(packageFiles.length).toBeGreaterThan(400);
  });

  it("prinde un mesaj de eroare citit pe server", () => {
    const sample = [
      `export const a = (voucher) => voucher.error?.message ?? null;`,
      `export const b = (error) => (error.details as { fields: string }).fields;`,
      `export const c = (error) => { const { message } = error; return message; };`,
      `export const d = (error) => getLogger().error({ reason: error.message }, "eșec");`,
    ].join("\n");
    expect(findErrorReads("x.ts", sample)).toEqual([
      "error.message",
      "error.details",
      "error.message",
    ]);
    expect(findErrorReads("x.tsx", `"use client";\n${sample}`)).toEqual([]);
  });

  it("codul de server al magazinului nu citește mesaje de eroare, în afara celor scrise", () => {
    const problems = files.flatMap(({ name, content }) =>
      findErrorReads(name, content)
        .filter((read) => !ALLOWED_READS.some((one) => one.file === name && one.read === read))
        .map((read) => `${name}: ${read}`),
    );
    expect(problems).toEqual([]);
  });

  it("fiecare citire permisă mai există", () => {
    for (const allowed of ALLOWED_READS) {
      const file = files.find((one) => one.name === allowed.file);
      expect(file && findErrorReads(file.name, file.content), allowed.file).toContain(allowed.read);
    }
  });

  it("nicio pagină a magazinului nu are cuvinte scrise într-un plural", () => {
    expect(
      findPluralWords("x.ts", `pluralRo(n, "punct", "puncte", m.many); altceva("x");`),
    ).toEqual(["punct", "puncte"]);
    const problems = files.flatMap(({ name, content }) =>
      findPluralWords(name, content).map((word) => `${name}: ${word}`),
    );
    expect(problems).toEqual([]);
  });

  it("fiecare nume de transport scris în packages/* este în listă", () => {
    expect(
      findShippingNames("x.ts", `const a = { carrier: "Curier Nou", service: "demo" };`),
    ).toEqual(["Curier Nou"]);
    const found = packageFiles.flatMap(({ name, content }) =>
      findShippingNames(name, content).map((text) => `${name}: ${text}`),
    );
    const listed = SHIPPING_NAMES.flatMap(({ file, names }) =>
      names.map((text) => `${file}: ${text}`),
    );
    expect([...new Set(found)].sort()).toEqual(listed.sort());
  });
});
