import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Datele structurate (Faza 17d, docs/19 §1): JSON-LD se scrie DOAR prin `JsonLdScript` (care scoate `<` din text, deci nicio valoare
 * din baza de date nu poate închide eticheta), iar același lucru nu se descrie și în microdata (entități `Product` duplicate).
 * Citește sursa ca text; `findStructuredDataViolations` e pură și testată pe fișiere sintetice.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const JSON_LD_COMPONENT = "apps/web/src/components/storefront/json-ld.tsx";

export interface SourceFile {
  path: string;
  content: string;
}

export function findStructuredDataViolations(files: readonly SourceFile[]): string[] {
  const problems: string[] = [];
  for (const file of files) {
    if (/\bitem(?:scope|prop|type)\b/.test(file.content)) {
      problems.push(`${file.path}: microdata (itemscope/itemprop/itemtype); folosește JSON-LD`);
    }
    if (file.path !== JSON_LD_COMPONENT && /application\/ld\+json/.test(file.content)) {
      problems.push(`${file.path}: JSON-LD scris în afara componentei JsonLdScript`);
    }
  }
  return problems;
}

const SKIP = new Set(["node_modules", ".next", ".turbo", "dist", "coverage", "generated", "test"]);

function walk(dir: string, out: SourceFile[] = []): SourceFile[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name) || name.startsWith(".next")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(name) && !/\.(test|spec)\.[cm]?tsx?$/.test(name)) {
      out.push({
        path: relative(root, full).replaceAll("\\", "/"),
        content: readFileSync(full, "utf8"),
      });
    }
  }
  return out;
}

describe("datele structurate (cazuri sintetice)", () => {
  it("prinde microdata, în orice formă", () => {
    for (const bad of [
      '<div itemscope itemtype="https://schema.org/Product">',
      "<span itemProp='name'>x</span>".replace("itemProp", "itemprop"),
    ]) {
      expect(findStructuredDataViolations([{ path: "a.tsx", content: bad }]), bad).toHaveLength(1);
    }
  });

  it("prinde JSON-LD scris de mână în afara componentei comune", () => {
    const content = '<script type="application/ld+json">{}</script>';
    expect(findStructuredDataViolations([{ path: "a.tsx", content }])).toHaveLength(1);
    expect(findStructuredDataViolations([{ path: JSON_LD_COMPONENT, content }])).toEqual([]);
  });

  it("codul curat trece", () => {
    expect(
      findStructuredDataViolations([{ path: "a.tsx", content: "<JsonLdScript data={x} />" }]),
    ).toEqual([]);
  });
});

describe("datele structurate (sursa reală)", () => {
  const files = [
    ...walk(join(root, "apps/web/src")),
    ...walk(join(root, "packages/ui/src")),
    ...walk(join(root, "packages/emails/src")),
  ];

  it("scanează sursa (nu trece în gol) și componenta JSON-LD există", () => {
    expect(files.some((file) => file.path === JSON_LD_COMPONENT)).toBe(true);
    expect(files.length).toBeGreaterThan(100);
  });

  it("niciun microdata și niciun JSON-LD în afara componentei comune", () => {
    expect(findStructuredDataViolations(files)).toEqual([]);
  });
});
