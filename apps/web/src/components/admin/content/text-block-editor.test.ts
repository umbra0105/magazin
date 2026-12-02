import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { getMessages } from "@/messages";

/**
 * Editorul «Text liber» (decizia utilizatorului, 2026-12-02): separat de editorul descrierii de produs, fără imagini și
 * tabele, cu dialog propriu pentru legături și texte românești pe butoane. Comportamentul din browser e în E2E.
 */
const here = fileURLToPath(new URL("./", import.meta.url));
const FILES = ["text-block-editor.tsx", "rich-text-field.tsx"];
const imports = (source: string): string[] =>
  [...source.matchAll(/(?:from\s+|import\(\s*)["']([^"']+)["']/g)].map((m) => m[1] as string);

describe("editorul «Text liber»", () => {
  const source = (file: string) => readFileSync(`${here}${file}`, "utf8");

  it("nu importă nimic din codul produselor și nicio extensie de imagini sau tabele", () => {
    for (const file of FILES) {
      const used = imports(source(file));
      expect(used.length, file).toBeGreaterThan(0);
      for (const name of used) {
        expect(name, `${file}: ${name}`).not.toMatch(
          /products|produse|editor-link|extension-image|extension-table|media-picker/,
        );
      }
    }
  });

  it("legătura se verifică cu aceeași regulă ca pe server și se cere într-un Dialog al aplicației", () => {
    // fără comentarii: textul explicativ poate numi etichetele interzise
    const code = source("text-block-editor.tsx")
      .replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/^\s*\/\/.*$/gm, "");
    expect(imports(code)).toContain("@ecom/shared/safe-link");
    expect(code).toContain("<Dialog");
    expect(code).not.toMatch(/window\.(prompt|confirm|alert)/);
    expect(code).not.toContain("<form");
  });

  it("fiecare buton al barei are text în română", () => {
    const texts = getMessages().admin.content.textEditor;
    for (const value of Object.values(texts)) expect(value).not.toBe("");
    expect(texts.bold).toBe("Aldin");
  });
});
