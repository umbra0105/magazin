/**
 * Fiecare text parametrizat din magazin poate fi schimbat doar dacă șablonul lui reface exact ce scrie funcția. Tipurile
 * argumentelor se iau din TypeScript, iar pentru fiecare se încearcă o baterie de valori.
 */
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";
import { storeRo } from "../store-ro";
import { isEditableTextPath, variantKey } from "./live";
import { TEXT_SPECS } from "./specs";
import { defaultTemplate, fill, placeholdersOf, valuesOf, variantOf } from "./templates";

type AnyFunction = (...args: unknown[]) => string;

function functionLeaves(value: object, prefix = ""): Map<string, AnyFunction> {
  const found = new Map<string, AnyFunction>();
  for (const [name, child] of Object.entries(value)) {
    const path = prefix === "" ? name : `${prefix}.${name}`;
    if (!isEditableTextPath(path)) continue;
    if (typeof child === "function") {
      found.set(path, ((child as { original?: AnyFunction }).original ?? child) as AnyFunction);
    } else if (child !== null && typeof child === "object") {
      for (const [key, fn] of functionLeaves(child, path)) found.set(key, fn);
    }
  }
  return found;
}

const NUMBERS = [0, 1, 2, 4.5, 5, 19, 20, 21, 101, 120, 1234, 1_048_576, 5_000_000];
const STRINGS = ["Pompă", "", "Trusă «$&» {nume}"];

/** Valorile de încercat pentru fiecare parametru al fiecărei funcții, după tipul lui declarat. */
function argumentValues(): (path: string) => unknown[][] {
  const file = fileURLToPath(new URL("../store-ro.ts", import.meta.url));
  const program = ts.createProgram([file], {
    strict: true,
    noEmit: true,
    skipLibCheck: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
  });
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(file.replaceAll("\\", "/")) as ts.SourceFile;
  const moduleSymbol = checker.getSymbolAtLocation(source) as ts.Symbol;
  const root = checker
    .getExportsOfModule(moduleSymbol)
    .find((symbol) => symbol.name === "storeRo") as ts.Symbol;

  const valuesFor = (type: ts.Type, path: string): unknown[] => {
    if (type.isUnion()) return [...new Set(type.types.flatMap((part) => valuesFor(part, path)))];
    if (type.isStringLiteral()) return [type.value];
    if (type.flags & ts.TypeFlags.StringLike) return STRINGS;
    if (type.flags & ts.TypeFlags.NumberLike) return NUMBERS;
    if (type.flags & ts.TypeFlags.Null) return [null];
    if (type.flags & ts.TypeFlags.Undefined) return [undefined];
    throw new Error(`Tip necunoscut la ${path}: ${checker.typeToString(type)}`);
  };

  return (path) => {
    let type = checker.getTypeOfSymbol(root);
    for (const step of path.split(".")) {
      type = checker.getTypeOfSymbol(checker.getPropertyOfType(type, step) as ts.Symbol);
    }
    const signature = type.getCallSignatures()[0] as ts.Signature;
    return signature
      .getParameters()
      .map((parameter) => valuesFor(checker.getTypeOfSymbol(parameter), path));
  };
}

const combinations = (lists: unknown[][]): unknown[][] =>
  lists.reduce<unknown[][]>(
    (all, list) => all.flatMap((args) => list.map((value) => [...args, value])),
    [[]],
  );

const leaves = functionLeaves(storeRo);

describe("textele parametrizate", () => {
  it("fiecare funcție are variabilele descrise și nimic nu e descris în plus", () => {
    expect([...leaves.keys()].filter((key) => !TEXT_SPECS[key])).toEqual([]);
    expect(Object.keys(TEXT_SPECS).filter((key) => !leaves.has(key))).toEqual([]);
  });

  it("numărul de variabile e numărul de parametri (afară de cele calculate)", () => {
    const types = argumentValues();
    const wrong = [...leaves.keys()].filter((key) => {
      const spec = TEXT_SPECS[key];
      if (!spec || spec.variants.every((variant) => variant.values)) return false;
      return types(key).length !== spec.vars.length;
    });
    expect(wrong).toEqual([]);
  });

  it("șablonul implicit refăcut cu valorile dă exact textul funcției", () => {
    const types = argumentValues();
    const different: string[] = [];
    for (const [key, original] of leaves) {
      const spec = TEXT_SPECS[key];
      if (!spec) continue;
      for (const args of combinations(types(key))) {
        const variant = variantOf(spec, args);
        const template = defaultTemplate(spec, variant, original as never);
        const rebuilt = fill(template, valuesOf(spec, variant, args));
        const expected = original(...args);
        if (rebuilt !== expected) {
          different.push(
            `${variantKey(key, variant.id)} ${JSON.stringify(args)}: «${rebuilt}» ≠ «${expected}» (${template})`,
          );
          break;
        }
      }
    }
    expect(different).toEqual([]);
  });

  it("șablonul implicit folosește doar variabilele descrise, fără resturi de probă", () => {
    const wrong: string[] = [];
    for (const [key, original] of leaves) {
      const spec = TEXT_SPECS[key];
      if (!spec) continue;
      expect(new Set(spec.variants.map((variant) => variant.id)).size).toBe(spec.variants.length);
      for (const variant of spec.variants) {
        const template = defaultTemplate(spec, variant, original as never);
        const unknown = placeholdersOf(template).filter((name) => !spec.vars.includes(name));
        if (template === "" || /[\uE000-\uF8FF]/.test(template) || unknown.length > 0) {
          wrong.push(`${variantKey(key, variant.id)}: «${template}»`);
        }
      }
    }
    expect(wrong).toEqual([]);
  });
});
