import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Reguli ale conținutului din Faza 16c, citite din sursă:
 *  - fiecare pagină a unei funcții opționale (blog, întrebări frecvente) își cere flag-ul, la fiecare cerere: cu funcția
 *    oprită răspunde 404, nu din cache;
 *  - formularul de contact nu trimite niciun email în cerere: în nucleu și în rută nu există trimitere sau randare de
 *    email, doar rândul din coadă.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const STOREFRONT = "apps/web/src/app/(storefront)";

function sources(dir: string): { path: string; code: string }[] {
  const out: { path: string; code: string }[] = [];
  const walk = (current: string) => {
    for (const name of readdirSync(current)) {
      const full = join(current, name);
      if (statSync(full).isDirectory()) walk(full);
      else if (/\.tsx?$/.test(name) && !/\.(test|spec)\./.test(name)) {
        out.push({
          path: relative(root, full).split(sep).join("/"),
          // comentariile pot numi funcțiile; contează codul
          code: readFileSync(full, "utf8")
            .replace(/\/\*[\s\S]*?\*\//g, "")
            .replace(/(^|[^:])\/\/.*$/gm, "$1"),
        });
      }
    }
  };
  walk(join(root, dir));
  return out;
}

describe("rutele funcțiilor opționale", () => {
  it.each([
    ["blog", "blog", 3],
    ["intrebari-frecvente", "faq", 1],
  ] as const)("paginile din «%s» cer flag-ul «%s» și se randează la cerere", (dir, flag, count) => {
    const pages = sources(`${STOREFRONT}/${dir}`).filter((f) => f.path.endsWith("/page.tsx"));
    expect(pages).toHaveLength(count);
    for (const page of pages) {
      expect(page.code, page.path).toMatch(new RegExp(`await requireFeature\\("${flag}"\\)`));
      expect(page.code, page.path).toMatch(/export const dynamic = "force-dynamic"/);
    }
  });
});

describe("formularul de contact", () => {
  it("nu trimite și nu randează niciun email în cerere", () => {
    const files = [
      ...sources("packages/core/src/contact"),
      ...sources("apps/web/src/app/api/contact"),
      ...sources("apps/web/src/lib").filter((f) => f.path.endsWith("/lib/contact.ts")),
    ];
    expect(files.length).toBeGreaterThanOrEqual(5);
    for (const file of files) {
      expect(file.code, file.path).not.toMatch(
        /sendMail|createMailer|nodemailer|renderTemplateEmail|@ecom\/emails|@ecom\/jobs/,
      );
    }
  });
});
