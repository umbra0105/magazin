import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { STRICT_PAGE_PATTERNS, cspClassOf } from "./csp-routes";

const appDir = fileURLToPath(new URL("../app", import.meta.url));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

/** `(grup)/a/[b]/page.tsx` → `/a/[b]`. */
function patternOf(file: string): string {
  const parts = relative(appDir, file)
    .split(sep)
    .slice(0, -1)
    .filter((part) => !/^\(.*\)$/.test(part));
  return `/${parts.join("/")}`;
}

/** O adresă de exemplu a modelului. */
const sample = (pattern: string): string =>
  pattern.replace(/\[\.\.\.[^\]]+\]/g, "a/b").replace(/\[[^\]]+\]/g, "x1");

const all = files(appDir);
const pages = all.filter((file) => /[\\/]page(\.e2e)?\.tsx$/.test(file)).map(patternOf);
const handlers = all.filter((file) => /[\\/]route\.ts$/.test(file)).map(patternOf);

/** Singurele pagini servite din cache (decizia utilizatorului, 2026-12-14). */
const CACHED = ["/", "/produs/[slug]", "/[slug]"];
/** Pagină de probă statică, doar în dezvoltare și E2E; în producție adresa ei e un 404, adică tot din cache. */
const HARNESS_AS_404 = "/harness-vitrina/consimtamant";

describe("clasa de politică a fiecărei rute din aplicație", () => {
  it("găsește rutele (testul nu trece pe un folder gol)", () => {
    expect(pages.length).toBeGreaterThan(100);
    expect(handlers.length).toBeGreaterThan(30);
    for (const pattern of CACHED) expect(pages).toContain(pattern);
  });

  it("orice pagină are politica strictă, în afară de acasă, produs și paginile CMS", () => {
    const wrong = pages
      .map((pattern) => ({ pattern, got: cspClassOf(sample(pattern)) }))
      .filter(
        ({ pattern, got }) =>
          got !== (CACHED.includes(pattern) || pattern === HARNESS_AS_404 ? "cached" : "strict"),
      );
    expect(wrong).toEqual([]);
  });

  it("rutele care nu întorc pagini (API, fișiere, feed) nu primesc politică de pagină", () => {
    const wrong = handlers
      .map((pattern) => ({ pattern, got: cspClassOf(sample(pattern)) }))
      .filter(({ got }) => got !== "none");
    expect(wrong).toEqual([]);
  });

  it("lista stricte nu are modele fără pagină", () => {
    expect(STRICT_PAGE_PATTERNS.filter((pattern) => !pages.includes(pattern))).toEqual([]);
  });

  it("adresele fără pagină sunt 404 (din cache), cu excepția celor din admin, care sunt dinamice", () => {
    for (const path of [
      "/nu-exista",
      "/a/b/c",
      "/cont/nu-exista",
      "/produs/a/b",
      "/blog/a/b",
      "/categorie",
    ]) {
      expect(cspClassOf(path), path).toBe("cached");
    }
    expect(cspClassOf("/admin/nu-exista")).toBe("strict");
  });

  it("bara de la final și un prefix asemănător nu schimbă clasa greșit", () => {
    expect(cspClassOf("/checkout/")).toBe("strict");
    expect(cspClassOf("/cos")).toBe("strict");
    expect(cspClassOf("/cosmetice")).toBe("cached");
    expect(cspClassOf("/administrare")).toBe("cached");
    expect(cspClassOf("/apicultura")).toBe("cached");
  });
});
