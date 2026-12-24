import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

/**
 * Vitrina scrie sumele cu «lei» (`formatStoreMoney`), nu cu codul monedei. Codul «RON» rămâne în plăți, facturi, feed,
 * date structurate, GA4 și exporturi (acelea nu trec prin formatarea de ecran).
 */
const root = fileURLToPath(new URL("../../", import.meta.url));

/** Tot ce vede clientul: paginile publice, componentele lor și adaptoarele de afișare. */
const STORE_FACING = [
  "apps/web/src/app/(storefront)",
  "apps/web/src/app/(checkout)",
  "apps/web/src/app/(oferta)",
  "apps/web/src/app/api/search",
  "apps/web/src/components/storefront",
  "apps/web/src/components/blocks",
  "apps/web/src/lib/storefront-catalog.ts",
  "apps/web/src/lib/account-format.ts",
  "apps/web/src/lib/cart-dto.ts",
  "apps/web/src/lib/checkout-dto.ts",
];

function walk(path: string, out: string[] = []): string[] {
  if (statSync(path).isFile()) {
    out.push(path);
    return out;
  }
  for (const name of readdirSync(path)) walk(join(path, name), out);
  return out;
}

export const usesCodeFormat = (content: string): boolean => /\bformatMoney\b/.test(content);

describe("vitrina afișează «lei»", () => {
  it("recunoaște formatarea cu codul monedei", () => {
    expect(usesCodeFormat('import { formatMoney } from "@/lib/money-input";')).toBe(true);
    expect(usesCodeFormat('import { formatStoreMoney } from "@/lib/money-input";')).toBe(false);
  });

  it("niciun fișier al vitrinei nu formatează cu codul", () => {
    const files = STORE_FACING.flatMap((path) => walk(join(root, path))).filter(
      (file) => /\.tsx?$/.test(file) && !/\.(test|e2e)\.tsx?$/.test(file),
    );
    expect(files.length).toBeGreaterThan(40);
    const offenders = files
      .filter((file) => usesCodeFormat(readFileSync(file, "utf8")))
      .map((file) => relative(root, file).split(sep).join("/"));
    expect(offenders).toEqual([]);
  });
});
