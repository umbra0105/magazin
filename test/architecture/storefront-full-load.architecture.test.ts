import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Încărcare completă spre paginile sensibile (Faza 18a). Un document păstrează politica de conținut cu care a fost încărcat,
 * iar paginile din cache (acasă, produs, CMS, 404) nu restricționează scripturile: o navigare de client de acolo spre coș,
 * finalizare, cont, autentificare, admin sau API ar păstra politica relaxată. De aceea, în afara adminului:
 *  - legăturile trec prin `StoreLink` (care pune un `<a>` obișnuit spre adresele sensibile), nu prin `next/link`;
 *  - navigarea programatică trece prin `navigateTo`, nu prin `router.push` / `replace` / `prefetch`.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const SOURCE_DIR = "apps/web/src";

/** Singurele locuri care pot folosi mecanismele Next direct. */
const LINK_ALLOWED = ["apps/web/src/components/store-link.tsx"];
const ROUTER_ALLOWED = ["apps/web/src/lib/sensitive-path.ts"];
/** Documentele de admin au mereu politica strictă (se încarcă doar din pagini sensibile). */
const ADMIN = /^apps\/web\/src\/(app\/\(admin\)|app\/\(preview\)|components\/admin)\//;

export interface SourceFile {
  path: string;
  content: string;
}

const stripComments = (content: string): string =>
  content.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

export function findFullLoadViolations(files: readonly SourceFile[]): string[] {
  const violations: string[] = [];
  for (const { path, content } of files) {
    if (ADMIN.test(path)) continue;
    const code = stripComments(content);
    if (/from\s+["']next\/link["']/.test(code) && !LINK_ALLOWED.includes(path)) {
      violations.push(`${path}: importă next/link; folosește StoreLink`);
    }
    if (
      /\brouter\s*\.\s*(push|replace|prefetch)\s*\(/.test(code) &&
      !ROUTER_ALLOWED.includes(path)
    ) {
      violations.push(`${path}: navighează cu router; folosește navigateTo`);
    }
    if (/useRouter\(\)\s*\.\s*(push|replace|prefetch)\s*\(/.test(code)) {
      violations.push(`${path}: navighează cu useRouter(); folosește navigateTo`);
    }
  }
  return violations;
}

function sources(dir: string): SourceFile[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) return sources(full);
    if (!/\.tsx?$/.test(name) || /\.(test|e2e)\.tsx?$/.test(name)) return [];
    return [
      {
        path: relative(root, full).replaceAll("\\", "/"),
        content: readFileSync(full, "utf8"),
      },
    ];
  });
}

describe("vitrina încarcă din nou paginile sensibile", () => {
  const files = sources(join(root, SOURCE_DIR));

  it("parcurge sursele aplicației", () => {
    expect(files.length).toBeGreaterThan(400);
  });

  it("nicio legătură sau navigare de client în afara mecanismelor comune", () => {
    expect(findFullLoadViolations(files)).toEqual([]);
  });

  it("prinde un Link de client, un router.push și le ignoră în admin și în comentarii", () => {
    const link = 'import Link from "next/link";';
    expect(
      findFullLoadViolations([{ path: "apps/web/src/components/storefront/x.tsx", content: link }]),
    ).toHaveLength(1);
    expect(
      findFullLoadViolations([
        { path: "apps/web/src/app/(storefront)/x/page.tsx", content: 'router.push("/cos");' },
      ]),
    ).toHaveLength(1);
    expect(
      findFullLoadViolations([
        { path: "apps/web/src/components/auth/x.tsx", content: "useRouter().replace(next);" },
      ]),
    ).toHaveLength(1);
    expect(
      findFullLoadViolations([
        { path: "apps/web/src/components/admin/x.tsx", content: link },
        { path: "apps/web/src/lib/y.ts", content: "// router.push('/cos')" },
      ]),
    ).toEqual([]);
  });
});
