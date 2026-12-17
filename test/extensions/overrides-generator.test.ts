/**
 * `scripts/generate-extension-overrides.mjs` (Faza 19): harta înlocuirilor de componente ale vitrinei. Fără folder, harta e goală
 * (vitrina identică); cu fișiere din lista închisă, le copiază în aplicație și le importă în hartă; orice altceva oprește construirea.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { OVERRIDABLE_COMPONENTS } from "../../apps/web/src/extensions-map/overridable";
import { read, root } from "../support/repo-files";

const GENERATOR = join(root, "scripts/generate-extension-overrides.mjs");
const temps: string[] = [];
afterEach(() => {
  while (temps.length > 0) rmSync(temps.pop() as string, { recursive: true, force: true });
});

function world() {
  const dir = mkdtempSync(join(tmpdir(), "ecom-overrides-"));
  temps.push(dir);
  const source = join(dir, "extensions");
  const target = join(dir, "map");
  mkdirSync(target);
  const run = () =>
    spawnSync(process.execPath, [GENERATOR, "--source", source, "--target", target], {
      encoding: "utf8",
    });
  return {
    dir,
    source,
    target,
    run,
    map: () => readFileSync(join(target, "overrides.ts"), "utf8"),
  };
}

const EMPTY = /export const EXTENSION_OVERRIDES: OverrideMap = \{\};/;

describe("generatorul înlocuirilor de componente", () => {
  it("fără folder: harta goală, nimic copiat", () => {
    const w = world();
    const result = w.run();
    expect(result.status, result.stderr).toBe(0);
    expect(w.map()).toMatch(EMPTY);
    expect(existsSync(join(w.target, "overrides"))).toBe(false);
  });

  it("folder gol sau fără `overrides/`: harta goală", () => {
    const w = world();
    mkdirSync(join(w.source, "blocks"), { recursive: true });
    expect(w.run().status).toBe(0);
    expect(w.map()).toMatch(EMPTY);
  });

  it("copiază înlocuirile din lista închisă și le importă în hartă", () => {
    const w = world();
    mkdirSync(join(w.source, "overrides"), { recursive: true });
    writeFileSync(
      join(w.source, "overrides", "ProductCard.tsx"),
      "export default function X() { return null; }\n",
    );
    writeFileSync(
      join(w.source, "overrides", "StoreFooter.tsx"),
      "export default function Y() { return null; }\n",
    );
    const result = w.run();
    expect(result.status, result.stderr).toBe(0);
    expect(w.map()).toContain('import ProductCard from "./overrides/ProductCard";');
    expect(w.map()).toContain('import StoreFooter from "./overrides/StoreFooter";');
    expect(w.map()).toMatch(/EXTENSION_OVERRIDES: OverrideMap = \{ ProductCard, StoreFooter \};/);
    expect(existsSync(join(w.target, "overrides", "ProductCard.tsx"))).toBe(true);
  });

  it("o a doua rulare, fără fișiere, curăță copiile vechi și goleşte harta (nu rămâne nimic din construirea precedentă)", () => {
    const w = world();
    mkdirSync(join(w.source, "overrides"), { recursive: true });
    writeFileSync(join(w.source, "overrides", "ProductCard.tsx"), "export default () => null;\n");
    w.run();
    rmSync(join(w.source, "overrides"), { recursive: true });
    expect(w.run().status).toBe(0);
    expect(w.map()).toMatch(EMPTY);
    expect(existsSync(join(w.target, "overrides"))).toBe(false);
  });

  it.each([
    "Cos.tsx",
    "productcard.tsx",
    "ProductCard.ts",
    "ProductCard.js",
    "ProductCard.tsx.bak",
    "ProductCard2.tsx",
  ])("un fișier cu numele «%s» oprește construirea (nu e în lista închisă)", (name) => {
    const w = world();
    mkdirSync(join(w.source, "overrides"), { recursive: true });
    try {
      writeFileSync(join(w.source, "overrides", name), "export default () => null;\n");
    } catch {
      return;
    }
    const result = w.run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("nume nepermis");
  });

  it("un subfolder sau o legătură în `overrides/` oprește construirea", () => {
    const w = world();
    mkdirSync(join(w.source, "overrides", "ProductCard"), { recursive: true });
    const result = w.run();
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("doar fișiere obișnuite");
    const l = world();
    mkdirSync(join(l.source, "real"), { recursive: true });
    mkdirSync(join(l.source), { recursive: true });
    try {
      symlinkSync(join(l.source, "real"), join(l.source, "overrides"), "junction");
    } catch {
      return;
    }
    expect(l.run().status).toBe(1);
  });

  it("lista de nume din script e aceeași cu cea din TypeScript", () => {
    const script = read("scripts/generate-extension-overrides.mjs");
    const names = /const ALLOWED = \[([^\]]*)\]/
      .exec(script)?.[1]
      ?.match(/"([A-Za-z]+)"/g)
      ?.map((n) => n.replaceAll('"', ""));
    expect(names).toEqual([...OVERRIDABLE_COMPONENTS]);
  });

  it("harta din depozit e cea goală (varianta generată nu se comite)", () => {
    expect(read("apps/web/src/extensions-map/overrides.ts")).toMatch(EMPTY);
    expect(read(".gitignore")).toContain("apps/web/src/extensions-map/overrides/");
  });

  it("construirea imaginii și serverul E2E rulează generatorul înainte de `next build`", () => {
    const image = read("scripts/image-build.sh");
    expect(image.indexOf("generate-extension-overrides.mjs")).toBeGreaterThan(0);
    expect(image.indexOf("generate-extension-overrides.mjs")).toBeLessThan(
      image.indexOf("next/dist/bin/next build"),
    );
    const e2e = read("scripts/e2e-server.mjs");
    expect(e2e.indexOf("generate-extension-overrides.mjs")).toBeLessThan(
      e2e.indexOf('[nextBin, "build"]'),
    );
    expect(e2e).toContain('"test", "fixtures", "extensions"');
  });
});
