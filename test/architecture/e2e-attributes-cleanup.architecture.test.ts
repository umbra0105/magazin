/**
 * Un fișier E2E care creează atribute de probă le și șterge (mini-faza `finisaje-a`). Rămase în baza de test, atributele
 * («Material», «Culoare»…) fac să pice, la a doua rulare pe aceeași bază, testele de import care le creează singure.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("../..", import.meta.url));

/** Ajutoarele din `packages/core/test/e2e-support.ts` care lasă atribute urmărite pentru ștergere. */
const SEEDS =
  /\b(seedE2eAttributeList|seedE2eFilterCatalog|seedE2eOptionFilter|trackE2eAttribute)\(/;
const CLEANUP = /\bremoveE2eAttributes\(\)/;

const files = (directory: string): string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return files(path);
    return /\.tsx?$/.test(entry.name) ? [path] : [];
  });

const offenders = (sources: ReadonlyArray<{ name: string; content: string }>): string[] =>
  sources
    .filter(({ content }) => SEEDS.test(content) && !CLEANUP.test(content))
    .map(({ name }) => name);

const specs = files(join(root, "e2e")).map((path) => ({
  name: relative(root, path).split(sep).join("/"),
  content: readFileSync(path, "utf8"),
}));

describe("atributele de probă din testele din browser", () => {
  it("prinde un fișier care seamănă și nu șterge", () => {
    expect(
      offenders([
        { name: "a.ts", content: "await seedE2eAttributeList(tag);" },
        { name: "b.ts", content: "await seedE2eFilterCatalog(tag); await removeE2eAttributes();" },
        { name: "c.ts", content: "altceva();" },
      ]),
    ).toEqual(["a.ts"]);
  });

  it("are de unde citi", () => {
    expect(specs.filter(({ content }) => SEEDS.test(content)).length).toBeGreaterThan(3);
  });

  it("fiecare fișier care creează atribute le și șterge", () => {
    expect(offenders(specs)).toEqual([]);
  });
});
