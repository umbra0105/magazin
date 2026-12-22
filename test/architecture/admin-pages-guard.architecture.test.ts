import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Test de arhitectură: fiecare pagină din zona de administrare își verifică ea însăși accesul. Layout-urile nu
 * se re-rulează la navigarea în aplicație, iar pagina și layout-ul se randează în paralel, deci o pagină nu se
 * poate baza pe layout (vezi `requireAdmin`). Pică dacă o pagină din `(admin)` nu cheamă `requireAdmin(`.
 *
 * Paginile zonei de import (`produse/import/**`, inclusiv istoricul importurilor și detaliile lor) cer în plus
 * permisiunea `products.write`, aceeași ca importul: istoricul arată fișiere, utilizatori și rapoarte.
 *
 * Citește sursa ca text; `findPageGuardViolations` e pură și testată pe fișiere sintetice.
 */

const root = fileURLToPath(new URL("../../", import.meta.url));

export interface SourceFile {
  path: string;
  content: string;
}

const ADMIN_PAGES = /^apps\/web\/src\/app\/\((admin|preview)\)\/.*\/page\.tsx$/;
const PREVIEW_AREA = "apps/web/src/app/(preview)/";
/** Ciornele paginilor legale au dreptul lor de citire (Faza 16d). */
const LEGAL_PREVIEW = "apps/web/src/app/(preview)/admin/previzualizare/pagini-legale/";
const IMPORT_AREA = "apps/web/src/app/(admin)/admin/produse/import/";
/** Conturile și rolurile: orice pagină de acolo cere `users.manage`. */
const STAFF_AREA = /^apps\/web\/src\/app\/\(admin\)\/admin\/setari\/(utilizatori|roluri)\//;
/** Singura pagină sub `/admin` care nu cere sesiune: acceptarea invitației (autorizată de jetonul din adresă). */
const PUBLIC_ADMIN_PAGE = "apps/web/src/app/(auth)/admin/invitatie/[token]/page.tsx";
/**
 * Configurarea 2FA obligatorie (Faza 20c): în afara cadrului păzit, fiindcă `requireAdmin` trimite chiar aici. Își
 * verifică singură starea sesiunii (test mai jos).
 */
const TWO_FACTOR_PAGE = "apps/web/src/app/(auth)/admin/doi-pasi/page.tsx";

export function findPageGuardViolations(files: readonly SourceFile[]): string[] {
  const problems: string[] = [];
  for (const file of files) {
    if (!ADMIN_PAGES.test(file.path)) continue;
    // comentariile pot numi funcția (documentație), codul trebuie s-o cheme
    const code = file.content.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    if (!/\brequireAdmin\s*\(/.test(code)) {
      problems.push(`${file.path}: pagină de admin fără requireAdmin(…)`);
      continue;
    }
    if (file.path.startsWith(PREVIEW_AREA)) {
      // previzualizarea arată conținut NEPUBLICAT: dreptul de citire al acelui conținut, la fiecare cerere, fără cache public
      const legal = file.path.startsWith(LEGAL_PREVIEW);
      const needed = legal ? "legal.read" : "content.read";
      const asked = legal
        ? /permission:\s*["']legal\.read["']/
        : /permission:\s*["']content\.read["']/;
      if (!asked.test(code)) {
        problems.push(
          `${file.path}: previzualizarea trebuie să ceară requireAdmin({ permission: "${needed}" })`,
        );
      }
      if (
        /unstable_cache|\brevalidate\b|getContentPage|getHomePage|generateStaticParams/.test(code)
      ) {
        problems.push(`${file.path}: previzualizarea nu folosește cache-ul paginilor publice`);
      }
    }
    if (STAFF_AREA.test(file.path) && !/permission:\s*["']users\.manage["']/.test(code)) {
      problems.push(`${file.path}: trebuie să ceară requireAdmin({ permission: "users.manage" })`);
    }
    if (file.path.startsWith(IMPORT_AREA) && !/permission:\s*["']products\.write["']/.test(code)) {
      problems.push(
        `${file.path}: pagina zonei de import trebuie să ceară requireAdmin({ permission: "products.write" })`,
      );
    }
  }
  return problems;
}

function walk(dir: string, out: string[]): void {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".next")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (name === "page.tsx") out.push(full);
  }
}

function loadPages(): SourceFile[] {
  const paths: string[] = [];
  walk(join(root, "apps", "web", "src", "app", "(admin)"), paths);
  walk(join(root, "apps", "web", "src", "app", "(preview)"), paths);
  return paths.map((full) => ({
    path: relative(root, full).split(sep).join("/"),
    content: readFileSync(full, "utf8"),
  }));
}

describe("paginile de admin își verifică accesul (sursa reală)", () => {
  const pages = loadPages();

  it("scanează paginile reale (nu trece în gol), inclusiv istoricul importurilor și detaliile lui", () => {
    expect(pages.length).toBeGreaterThan(10);
    const paths = pages.map((p) => p.path);
    expect(paths).toEqual(
      expect.arrayContaining([
        "apps/web/src/app/(admin)/admin/produse/import/page.tsx",
        "apps/web/src/app/(admin)/admin/produse/import/istoric/page.tsx",
        "apps/web/src/app/(admin)/admin/produse/import/istoric/[id]/page.tsx",
        "apps/web/src/app/(preview)/admin/previzualizare/pagini/[id]/page.tsx",
        "apps/web/src/app/(preview)/admin/previzualizare/pagini-legale/[id]/page.tsx",
      ]),
    );
  });

  it("nicio pagină nu lipsește de requireAdmin; zona de import cere products.write", () => {
    expect(findPageGuardViolations(pages)).toEqual([]);
  });

  it("configurarea 2FA cere o sesiune care are chiar de configurat, altfel trimite mai departe", () => {
    const code = readFileSync(join(root, TWO_FACTOR_PAGE), "utf8");
    expect(code).toMatch(/await getCurrentResolution\(\)/);
    expect(code).toMatch(/status !== "two-factor-setup-required"\)\s*\{\s*redirect\(/);
  });

  it("în afara zonei păzite, sub /admin există doar invitația și configurarea 2FA", () => {
    const all: string[] = [];
    walk(join(root, "apps", "web", "src", "app"), all);
    const outside = all
      .map((full) => relative(root, full).split(sep).join("/"))
      .filter((path) => path.includes("/admin/") && !ADMIN_PAGES.test(path));
    expect(outside.sort()).toEqual([TWO_FACTOR_PAGE, PUBLIC_ADMIN_PAGE]);
  });

  it("paginile de utilizatori și roluri cer users.manage", () => {
    const staff = pages.filter((page) => STAFF_AREA.test(page.path));
    expect(staff.length).toBeGreaterThanOrEqual(4);
    const weak = {
      path: "apps/web/src/app/(admin)/admin/setari/roluri/x/page.tsx",
      content: "await requireAdmin({ permission: 'settings.read' });",
    };
    expect(findPageGuardViolations([weak])).toEqual([expect.stringContaining("users.manage")]);
  });
});

describe("findPageGuardViolations pe fișiere sintetice (testul pică când trebuie)", () => {
  const page = (path: string, content: string): SourceFile => ({
    path: `apps/web/src/app/(admin)/admin/${path}/page.tsx`,
    content,
  });

  it("prinde o pagină de istoric fără nicio verificare de acces", () => {
    expect(
      findPageGuardViolations([
        page("produse/import/istoric", "export default async function P() { return null; }"),
      ]),
    ).toEqual([expect.stringContaining("fără requireAdmin")]);
  });

  it("prinde o pagină de import care verifică doar accesul în admin, nu products.write", () => {
    expect(
      findPageGuardViolations([
        page("produse/import/istoric", "await requireAdmin();\nexport default function P() {}"),
        page("produse/import/istoric/[id]", 'await requireAdmin({ permission: "products.read" });'),
      ]),
    ).toHaveLength(2);
  });

  it("previzualizarea cere content.read și nu atinge cache-ul public", () => {
    const preview = (content: string): SourceFile => ({
      path: "apps/web/src/app/(preview)/admin/previzualizare/x/page.tsx",
      content,
    });
    expect(findPageGuardViolations([preview("await requireAdmin();")])).toHaveLength(1);
    expect(
      findPageGuardViolations([
        preview('await requireAdmin({ permission: "content.read" }); await getContentPage("x");'),
      ]),
    ).toHaveLength(1);
    expect(
      findPageGuardViolations([preview('await requireAdmin({ permission: "content.read" });')]),
    ).toEqual([]);
  });

  it("previzualizarea paginilor legale cere legal.read, nu doar dreptul de conținut", () => {
    const legal = (permission: string): SourceFile => ({
      path: "apps/web/src/app/(preview)/admin/previzualizare/pagini-legale/[id]/page.tsx",
      content: `await requireAdmin({ permission: "${permission}" });`,
    });
    expect(findPageGuardViolations([legal("content.read")])).toEqual([
      expect.stringContaining('requireAdmin({ permission: "legal.read" })'),
    ]);
    expect(findPageGuardViolations([legal("legal.read")])).toEqual([]);
  });

  it("acceptă paginile corecte; un comentariu cu numele funcției nu ține loc de apel", () => {
    expect(
      findPageGuardViolations([
        page("produse/import/istoric", 'await requireAdmin({ permission: "products.write" });'),
        page("categorii", 'await requireAdmin({ permission: "products.read" });'),
        page("media", "await requireAdmin();"),
        // un comentariu care numește funcția nu ține loc de apel
        page(
          "produse/import/x",
          '// requireAdmin({ permission: "products.write" })\nexport default () => null;',
        ),
      ]),
    ).toEqual([
      expect.stringContaining("produse/import/x/page.tsx: pagină de admin fără requireAdmin"),
    ]);
  });
});
