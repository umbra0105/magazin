import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { RESERVED_PAGE_SLUGS } from "../../packages/core/src/cms/page-slug";
import { LEGAL_KINDS, LEGAL_SLUGS, type LegalKind } from "../../packages/shared/src/legal";

/**
 * Registrul paginilor legale (Faza 16d) ↔ rute ↔ adrese rezervate. Un tip nou fără rută în vitrină sau cu adresa liberă
 * pentru o pagină de conținut pică aici: ar fi o pagină legală publicată pe care n-o vede nimeni, sau o pagină de conținut
 * care se dă drept pagină legală.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const STOREFRONT = "apps/web/src/app/(storefront)";

export function findLegalRouteViolations(
  kinds: readonly string[],
  slugs: Readonly<Record<string, string>>,
  reserved: ReadonlySet<string>,
  page: (slug: string) => string | null,
): string[] {
  const problems: string[] = [];
  for (const kind of kinds) {
    const slug = slugs[kind];
    if (!slug) {
      problems.push(`${kind}: nu are adresă în registru`);
      continue;
    }
    if (!reserved.has(slug)) problems.push(`${kind}: adresa «${slug}» nu e rezervată`);
    const source = page(slug);
    if (source === null) {
      problems.push(`${kind}: lipsește ruta ${STOREFRONT}/${slug}/page.tsx`);
    } else if (!new RegExp(`legalRoute\\(\\s*["']${kind}["']\\s*\\)`).test(source)) {
      problems.push(`${kind}: ruta «${slug}» nu desenează legalRoute("${kind}")`);
    }
  }
  return problems;
}

const realPage = (slug: string): string | null => {
  const file = join(root, STOREFRONT, slug, "page.tsx");
  return existsSync(file) ? readFileSync(file, "utf8") : null;
};

describe("paginile legale: registru, rute, adrese rezervate (cazuri sintetice)", () => {
  const slugs = { terms: "termeni", nou: "pagina-noua" };

  it("prinde un tip fără adresă, cu adresa liberă, fără rută sau cu ruta altui tip", () => {
    expect(findLegalRouteViolations(["lipsa"], slugs, new Set(), () => null)).toEqual([
      expect.stringContaining("nu are adresă"),
    ]);
    expect(findLegalRouteViolations(["nou"], slugs, new Set(), () => null)).toEqual([
      expect.stringContaining("nu e rezervată"),
      expect.stringContaining("lipsește ruta"),
    ]);
    expect(
      findLegalRouteViolations(["terms"], slugs, new Set(["termeni"]), () => 'legalRoute("nou")'),
    ).toEqual([expect.stringContaining("nu desenează")]);
    expect(
      findLegalRouteViolations(["terms"], slugs, new Set(["termeni"]), () => 'legalRoute("terms")'),
    ).toEqual([]);
  });
});

describe("paginile legale: registru, rute, adrese rezervate (sursa reală)", () => {
  it("are cele șase tipuri", () => {
    expect([...LEGAL_KINDS] satisfies LegalKind[]).toHaveLength(6);
  });

  it("fiecare tip are rută în vitrină și adresa rezervată pentru paginile de conținut", () => {
    expect(
      findLegalRouteViolations(LEGAL_KINDS, LEGAL_SLUGS, RESERVED_PAGE_SLUGS, realPage),
    ).toEqual([]);
  });
});
