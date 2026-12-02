import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Dialogurile editorului de conținut se montează în afara formularului paginii, dar ÎN suprafața adminului
 * (`[data-surface="admin"]`, docs/17). Un portal în `document.body` iese din suprafață: dialogul ia culorile, fontul și
 * raza vitrinei (văzut în capturile Fazei 16a: dialog alb pe tema închisă). Comportamentul din browser e în E2E.
 */
const here = fileURLToPath(new URL("./", import.meta.url));
const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

describe("dialogurile editorului de conținut", () => {
  const files = readdirSync(here).filter((file) => file.endsWith(".tsx"));

  it("se montează doar prin `adminPortal`, nu direct în `document.body`", () => {
    expect(files.length).toBeGreaterThan(5);
    for (const file of files.filter((name) => name !== "admin-portal.tsx")) {
      const code = withoutComments(readFileSync(`${here}${file}`, "utf8"));
      expect(code, file).not.toMatch(/createPortal|document\.body/);
    }
  });

  it("`adminPortal` țintește suprafața adminului", () => {
    const code = withoutComments(readFileSync(`${here}admin-portal.tsx`, "utf8"));
    expect(code).toContain('[data-surface="admin"]');
  });
});
