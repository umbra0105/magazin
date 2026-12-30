import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * Formularele paginilor încărcate din nou (Faza 18a). Între afișarea HTML-ului și activarea paginii, un câmp primește text care
 * apoi se șterge, un buton nu face nimic, iar un formular fără `method` se trimite nativ, cu datele în adresă. De aceea orice
 * formular al vitrinei și al autentificării, și butoanele paginilor de comandă și de cont, stau în `UntilActive`, care le ține
 * inactive până atunci. Comportamentul e verificat în browser de `e2e/forms-activation.spec.ts`; aici doar nu scapă unul nou.
 *
 * La fel în asistentul de instalare și în administrare (mini-faza `finisaje-d`), verificate în browser de
 * `e2e/install.spec.ts` și `e2e/admin-ecrane.spec.ts`: codul de instalare și parola proprietarului nu au voie să ajungă în
 * adresă, iar ce s-a completat nu se pierde. Aici fiecare `<form>` se verifică în parte.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const WEB = "apps/web/src";
const FORM_DIRS = [`${WEB}/components/auth`, `${WEB}/components/storefront`];
const ADMIN_DIRS = [
  `${WEB}/components/admin`,
  `${WEB}/components/install`,
  `${WEB}/app/(admin)`,
  `${WEB}/app/(install)`,
];

/** Componente doar cu butoane (fără `<form onSubmit>`) și paginile cu butoane randate de server. */
const BUTTON_FILES = [
  "components/storefront/reviews/account-reviews.tsx",
  "components/storefront/account/account-sign-out.tsx",
  "components/storefront/account/cancel-return-button.tsx",
  "components/storefront/account/reorder-button.tsx",
  "components/storefront/checkout/verify-email-notice.tsx",
  "components/storefront/offer/offer-continue.tsx",
  "components/storefront/payment/card-payment-status.tsx",
  "components/storefront/payment/pay-by-link-button.tsx",
  "app/(storefront)/cos/page.tsx",
  "app/(storefront)/cont/favorite/page.tsx",
].map((path) => `${WEB}/${path}`);

export interface SourceFile {
  path: string;
  content: string;
}

const stripComments = (content: string): string =>
  content.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const gated = (code: string): boolean => /<UntilActive[\s>]/.test(code);

export function findUngatedForms(files: readonly SourceFile[]): string[] {
  return files
    .filter(({ path }) => FORM_DIRS.some((dir) => path.startsWith(`${dir}/`)))
    .filter(({ content }) => {
      const code = stripComments(content);
      return /<form[\s>]/.test(code) && /onSubmit=\{/.test(code) && !gated(code);
    })
    .map(({ path }) => `${path}: formular fără UntilActive`);
}

const CONTROLS = new Set(["button", "input", "select", "textarea", "Button", "Input", "Textarea"]);

const isUntilActive = (node: ts.Node, source: ts.SourceFile): boolean =>
  ts.isJsxElement(node) && node.openingElement.tagName.getText(source) === "UntilActive";

function insideUntilActive(node: ts.Node, source: ts.SourceFile): boolean {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (isUntilActive(parent, source)) return true;
  }
  return false;
}

/** Tot ce e în formular stă într-un singur `UntilActive`: un buton lăsat în afara lui ar trimite formularul. */
function wrapsAllChildren(node: ts.JsxElement, source: ts.SourceFile): boolean {
  const children = node.children.filter(
    (child) =>
      !(ts.isJsxText(child) && child.containsOnlyTriviaWhiteSpaces) &&
      !(ts.isJsxExpression(child) && !child.expression),
  );
  return children.length === 1 && isUntilActive(children[0]!, source);
}

/**
 * Formularele asistentului și ale administrării care se pot trimite înainte de activare. Scutite sunt doar cele care merg și
 * fără JavaScript, deci fără `onSubmit`: filtrele `method="get"` și cele cu `action` care au `method` scris sau stau într-o
 * componentă de server (acțiuni de server, export). Un buton legat de un formular prin `form="…"` din afara lui se socotește
 * la fel.
 */
export function findSubmittableForms(files: readonly SourceFile[]): string[] {
  return files
    .filter(({ path }) => ADMIN_DIRS.some((dir) => path.startsWith(`${dir}/`)))
    .flatMap(({ path, content }) => {
      const source = ts.createSourceFile(
        path,
        content,
        ts.ScriptTarget.Latest,
        true,
        ts.ScriptKind.TSX,
      );
      const client = /^\s*["']use client["']/.test(stripComments(content));
      const found: string[] = [];
      const visit = (node: ts.Node): void => {
        const opening = ts.isJsxElement(node)
          ? node.openingElement
          : ts.isJsxSelfClosingElement(node)
            ? node
            : null;
        if (opening) {
          const tag = opening.tagName.getText(source);
          const names = opening.attributes.properties.map((property) =>
            ts.isJsxAttribute(property) ? property.name.getText(source) : "...",
          );
          const has = (name: string) => names.includes(name);
          const line = source.getLineAndCharacterOfPosition(opening.getStart(source)).line + 1;
          if (tag === "form") {
            const get = opening.attributes.properties.some(
              (property) =>
                ts.isJsxAttribute(property) && property.getText(source) === 'method="get"',
            );
            const native =
              !has("onSubmit") &&
              !has("...") &&
              (get || (has("action") && (has("method") || !client)));
            const gatedForm =
              insideUntilActive(node, source) ||
              (ts.isJsxElement(node) && wrapsAllChildren(node, source));
            if (!native && !gatedForm) found.push(`${path}:${line}: formular fără UntilActive`);
          } else if (CONTROLS.has(tag) && has("form") && !insideUntilActive(node, source)) {
            found.push(`${path}:${line}: control legat de un formular, fără UntilActive`);
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(source);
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

describe("formularele sunt inactive până la activarea paginii", () => {
  const files = sources(join(root, WEB));

  it("niciun formular al vitrinei sau al autentificării fără UntilActive", () => {
    expect(files.length).toBeGreaterThan(200);
    expect(findUngatedForms(files)).toEqual([]);
  });

  it("niciun formular al asistentului sau al administrării nu se trimite înainte de activare", () => {
    const admin = files.filter(({ path }) => ADMIN_DIRS.some((dir) => path.startsWith(`${dir}/`)));
    expect(admin.filter(({ content }) => /<form[\s>]/.test(content)).length).toBeGreaterThan(100);
    expect(findSubmittableForms(files)).toEqual([]);
  });

  it("componentele și paginile cu butoane folosesc UntilActive", () => {
    const missing = BUTTON_FILES.filter((path) => {
      const file = files.find((entry) => entry.path === path);
      return !file || !gated(stripComments(file.content));
    });
    expect(missing).toEqual([]);
  });

  it("formularul de contact e protejat: pagina se deschide și direct, din adresă", () => {
    const path = `${WEB}/components/storefront/contact/contact-form.tsx`;
    const form = files.find((entry) => entry.path === path);
    expect(form && gated(stripComments(form.content))).toBe(true);
  });

  it("prinde un formular nou fără UntilActive și nu se plânge de cel protejat", () => {
    const path = `${WEB}/components/storefront/nou.tsx`;
    const form = "<form noValidate onSubmit={save}><input /></form>";
    expect(findUngatedForms([{ path, content: form }])).toHaveLength(1);
    expect(
      findUngatedForms([
        { path, content: form.replace("<input />", "<UntilActive><input /></UntilActive>") },
      ]),
    ).toEqual([]);
  });

  it.each([
    "components/admin/nou.tsx",
    "components/install/nou.tsx",
    "app/(admin)/admin/x/page.tsx",
  ])("prinde un formular nou în %s, inclusiv unul protejat doar pe jumătate", (name) => {
    const check = (content: string) =>
      findSubmittableForms([{ path: `${WEB}/${name}`, content }]).length;
    const client = (body: string) => `"use client";\nexport const X = () => (${body});`;
    expect(check(client("<form onSubmit={save}><input /></form>"))).toBe(1);
    expect(check(client("<form onSubmit={save}><UntilActive><input /></UntilActive></form>"))).toBe(
      0,
    );
    expect(check(client("<UntilActive><form onSubmit={save}><input /></form></UntilActive>"))).toBe(
      0,
    );
    // butonul din afara blocului trimite formularul
    expect(
      check(client("<form onSubmit={save}><UntilActive><input /></UntilActive><button /></form>")),
    ).toBe(1);
    expect(check(client('<div><button form="f" /><SaveBar form={state} /></div>'))).toBe(1);
    // fără `method` și fără `onSubmit`, într-o componentă de client, trimiterea nativă nu e acoperită
    expect(check(client("<form action={save}><input /></form>"))).toBe(1);
    expect(check(client("<form><input /></form>"))).toBe(1);
    expect(check(client('<form action="/admin" method="get"><input /></form>'))).toBe(0);
    expect(check("export const X = () => <form action={save}><input /></form>;")).toBe(0);
    // filtrele `method="get"` merg fără JavaScript; cu `onSubmit` nu mai sunt scutite
    expect(check('export const X = () => <form method="get"><input /></form>;')).toBe(0);
    expect(check(client('<form method="get" onSubmit={save}><input /></form>'))).toBe(1);
    expect(check('export const X = () => <form method="post"><input /></form>;')).toBe(1);
  });
});
