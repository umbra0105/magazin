import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Acțiunile de la finalizarea comenzii și de la plata unei oferte NU recunosc erorile după clasă. În build-ul de producție
 * pagina și acțiunea au copii separate ale claselor, iar serviciile (ținute pe proces) sunt create de oricare: `instanceof`
 * dădea fals, iar clientul primea mesajul generic. Se folosește `isDomainError` / `isValidationError` din `lib/domain-error`,
 * care se uită la forma și la codul stabil al erorii.
 */
const root = fileURLToPath(new URL("../../", import.meta.url));
const FOLDERS = [
  "apps/web/src/app/(checkout)/checkout",
  "apps/web/src/app/(oferta)/oferta/[jeton]",
];

export interface SourceFile {
  path: string;
  content: string;
}

/** `instanceof` pe orice clasă de eroare, în afară de `Error` (clasa limbajului, aceeași în toate copiile). */
const CLASS_CHECK = /\binstanceof\s+(?!Error\b)[A-Z]\w*Error\b/g;

export function findClassChecks(files: readonly SourceFile[]): string[] {
  return files.flatMap((file) => {
    const code = file.content.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
    return [...code.matchAll(CLASS_CHECK)].map((match) => `${file.path}: ${match[0]}`);
  });
}

describe("recunoașterea erorilor în acțiunile de comandă și de ofertă (cazuri sintetice)", () => {
  const file = (content: string): SourceFile => ({ path: "actions.ts", content });

  it("prinde instanceof pe clasele de eroare, pe mai multe linii", () => {
    for (const bad of [
      "if (error instanceof DomainError) {}",
      "if (error instanceof ValidationError) {}",
      "if (error instanceof OrderError || x) {}",
      "if (error\n  instanceof\n  OfferError) {}",
    ]) {
      expect(findClassChecks([file(bad)]), bad).toHaveLength(1);
    }
  });

  it("lasă Error, comentariile și helper-ul", () => {
    expect(
      findClassChecks([
        file("if (error instanceof Error) {}"),
        file("// error instanceof DomainError\n/* instanceof OrderError */"),
        file("if (isDomainError(error) && error.code === 'X') {}"),
        file("if (value instanceof Date) {}"),
      ]),
    ).toEqual([]);
  });
});

describe("recunoașterea erorilor în acțiunile de comandă și de ofertă (sursa reală)", () => {
  const files = FOLDERS.flatMap((folder) =>
    readdirSync(join(root, folder))
      .filter((name) => /\.tsx?$/.test(name))
      .map((name) => ({
        path: `${folder}/${name}`,
        content: readFileSync(join(root, folder, name), "utf8"),
      })),
  );

  it("scanează acțiunile reale (nu trece în gol)", () => {
    expect(files.filter((f) => f.path.endsWith("/actions.ts"))).toHaveLength(2);
  });

  it("nicio verificare de clasă pe erori", () => {
    expect(findClassChecks(files)).toEqual([]);
  });
});
