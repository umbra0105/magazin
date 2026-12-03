import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Versiunile paginilor legale (Faza 16d). Baza refuză modificarea și ștergerea unei versiuni publicate; aici se păzește
 * restul, în sursă:
 *  1. nimic din aplicație sau din migrații nu șterge și nu golește versiunile sau documentele (decizia utilizatorului,
 *     2026-12-03); golirea întregii tabele, pe care triggerul de rând n-o oprește, există DOAR în suportul de test, cu gardă
 *     pe numele bazei;
 *  2. versiunile se scriu doar prin `LegalService` (curățare, drepturi, jurnal).
 */
const root = fileURLToPath(new URL("../../", import.meta.url));

export interface SourceFile {
  path: string;
  content: string;
}

const ERASE: readonly { name: string; pattern: RegExp }[] = [
  {
    name: "ștergere prin Prisma",
    pattern: /\blegalDocument(?:Version)?\s*\.\s*(?:delete|deleteMany)\b/,
  },
  {
    name: "DELETE în SQL",
    pattern: /\bdelete\s+from\s+(?:only\s+)?[\\"'`]*legal_document/i,
  },
  {
    name: "golirea tabelei în SQL",
    pattern: /\btruncate\s+(?:table\s+)?(?:only\s+)?[\\"'`]*legal_document/i,
  },
];

const WRITE = /\blegalDocumentVersion\s*\.\s*(?:create|createMany|update|updateMany|upsert)\b/;
const WRITER = "packages/core/src/legal/legal-service.ts";

/** Suportul de test care are voie să GOLEASCĂ tabela de versiuni (și numai asta). */
const MAY_TRUNCATE: readonly string[] = [
  "packages/core/src/test-utils/legal-fixtures.ts",
  "packages/core/test/e2e-support.ts",
];
const ALLOWED_TRUNCATE = /TRUNCATE TABLE "legal_document_version"/g;

const isTestFile = (path: string): boolean => /\.(test|spec)\.[cm]?tsx?$/.test(path);

export function findLegalVersionViolations(files: readonly SourceFile[]): string[] {
  const problems: string[] = [];
  for (const file of files) {
    if (isTestFile(file.path)) continue;
    const text = MAY_TRUNCATE.includes(file.path)
      ? file.content.replace(ALLOWED_TRUNCATE, "")
      : file.content;
    for (const { name, pattern } of ERASE) {
      if (pattern.test(text)) problems.push(`${file.path}: ${name} pe paginile legale`);
    }
    if (WRITE.test(text) && file.path !== WRITER) {
      problems.push(`${file.path}: scrie versiuni legale în afara LegalService`);
    }
  }
  return problems;
}

const SKIP = new Set(["node_modules", ".next", ".turbo", "dist", "coverage", "generated"]);

function walk(dir: string, out: SourceFile[] = []): SourceFile[] {
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name) || name.startsWith(".next")) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|mts|mjs|sql)$/.test(name)) {
      out.push({
        path: relative(root, full).replaceAll("\\", "/"),
        content: readFileSync(full, "utf8"),
      });
    }
  }
  return out;
}

describe("detectorul (cazuri sintetice)", () => {
  const check = (path: string, content: string) => findLegalVersionViolations([{ path, content }]);

  it.each([
    "await db.legalDocumentVersion.delete({ where: { id } })",
    "await tx.legalDocumentVersion.deleteMany({})",
    "await tx.legalDocument.deleteMany()",
    "await db.$executeRawUnsafe('DELETE FROM \"legal_document_version\"')",
    "delete from legal_document where id = '1';",
    'TRUNCATE TABLE "legal_document_version";',
    "truncate legal_document cascade;",
  ])("prinde: %s", (sample) => {
    expect(check("packages/core/src/altceva.ts", sample).length).toBeGreaterThan(0);
  });

  it("scrierea în afara serviciului e prinsă; în serviciu, nu", () => {
    const sample = "await tx.legalDocumentVersion.update({ where: { id }, data })";
    expect(check("apps/web/src/lib/altceva.ts", sample)).toHaveLength(1);
    expect(check(WRITER, sample)).toEqual([]);
  });

  it("suportul de test poate goli doar tabela de versiuni, cu forma exactă", () => {
    const fixture = MAY_TRUNCATE[0] as string;
    expect(check(fixture, 'TRUNCATE TABLE "legal_document_version"')).toEqual([]);
    expect(check(fixture, 'TRUNCATE TABLE "legal_document"')).toHaveLength(1);
    expect(check(fixture, 'DELETE FROM "legal_document_version"')).toHaveLength(1);
    expect(
      check("packages/core/src/alt.ts", 'TRUNCATE TABLE "legal_document_version"'),
    ).toHaveLength(1);
  });

  it("testele nu sunt cod de aplicație", () => {
    expect(
      check("packages/core/src/legal/x.integration.test.ts", "tx.legalDocument.delete()"),
    ).toEqual([]);
  });
});

describe("sursa reală", () => {
  const files = ["apps", "packages"].flatMap((group) => walk(join(root, group)));

  it("scanează sursele și migrarea (nu trece în gol)", () => {
    expect(files.map((f) => f.path)).toContain(WRITER);
    expect(files.some((f) => f.path.endsWith("_legal_pages/migration.sql"))).toBe(true);
  });

  it("nimic nu șterge versiunile legale și nimic nu le scrie în afara serviciului", () => {
    expect(findLegalVersionViolations(files)).toEqual([]);
  });

  it("garda golirii refuză o bază fără «test» în nume", () => {
    const fixture = readFileSync(join(root, MAY_TRUNCATE[0] as string), "utf8");
    expect(fixture).toContain("isTestDatabaseName(name)");
    expect(fixture.indexOf("isTestDatabaseName(name)")).toBeLessThan(
      fixture.indexOf('TRUNCATE TABLE "legal_document_version"'),
    );
  });
});
