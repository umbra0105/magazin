import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ReserveModuleIdZeroPlugin } from "./webpack-reserved-module-id";

/** Același webpack cu care construiește Next: cel inclus în pachetul lui. */
interface BundledWebpack {
  webpack: {
    (config: object, done: (error: Error | null, stats?: WebpackStats) => void): void;
    ids: { DeterministicModuleIdsPlugin: new (options: object) => object };
  };
  init(): void;
}
interface WebpackStats {
  hasErrors(): boolean;
  toJson(options: object): { modules?: { id: string | number | null }[] };
}

const bundled = createRequire(import.meta.url)(
  "next/dist/compiled/webpack/webpack",
) as BundledWebpack;

let dir = "";

beforeAll(() => {
  bundled.init();
  dir = mkdtempSync(join(tmpdir(), "module-id-"));
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

/**
 * Construiește `count` module cu id-uri dintr-un singur interval de 10 (0–9), ca toate sau aproape toate id-urile să fie
 * folosite, și întoarce id-urile primite.
 */
function moduleIds(count: number, plugins: object[]): Promise<number[]> {
  const names = Array.from({ length: count - 1 }, (_, index) => `m${index}`);
  for (const name of names) writeFileSync(join(dir, `${name}.js`), `module.exports = "${name}";\n`);
  writeFileSync(join(dir, "entry.js"), names.map((name) => `require("./${name}.js");`).join("\n"));
  const config = {
    mode: "production",
    context: dir,
    entry: "./entry.js",
    output: { path: join(dir, "out") },
    optimization: { moduleIds: false, concatenateModules: false, minimize: false },
    plugins: [
      new bundled.webpack.ids.DeterministicModuleIdsPlugin({ maxLength: 1, fixedLength: true }),
      ...plugins,
    ],
  };
  return new Promise((resolve, reject) => {
    bundled.webpack(config, (error, stats) => {
      if (error || !stats || stats.hasErrors()) return reject(error ?? new Error("build picat"));
      const modules = stats.toJson({ all: false, modules: true, ids: true }).modules ?? [];
      resolve(modules.map((module) => Number(module.id)).sort((a, b) => a - b));
    });
  });
}

describe("id-ul de modul 0 nu se dă niciunui modul", () => {
  it("fără rezervare, webpack dă și id-ul 0", async () => {
    expect(await moduleIds(10, [])).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  });

  it("cu rezervare, modulele primesc doar id-urile 1–9", async () => {
    expect(await moduleIds(9, [new ReserveModuleIdZeroPlugin()])).toEqual([
      1, 2, 3, 4, 5, 6, 7, 8, 9,
    ]);
  });

  it("construirea aplicației folosește rezervarea", () => {
    const config = readFileSync(new URL("../../next.config.ts", import.meta.url), "utf8");
    expect(config).toContain("new ReserveModuleIdZeroPlugin()");
  });
});
