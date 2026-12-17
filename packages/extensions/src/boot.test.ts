import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bootExtensions } from "./boot";
import { eventHandlers, resetExtensionsForTests } from "./registry";

let root: string | null = null;
afterEach(() => {
  resetExtensionsForTests();
  if (root) rmSync(root, { recursive: true, force: true });
  root = null;
});

function makeExtension(): string {
  root = mkdtempSync(join(tmpdir(), "boot-"));
  const dir = join(root, "salut");
  mkdirSync(dir);
  writeFileSync(
    join(dir, "extension.json"),
    JSON.stringify({
      name: "salut",
      version: "1.0.0",
      core: { min: "0.1.0" },
      entry: "index.mjs",
      hooks: { events: ["order.placed"], filters: [] },
    }),
  );
  writeFileSync(
    join(dir, "index.mjs"),
    `export default (api) => { api.on("order.placed", () => {}); };`,
  );
  return root;
}

describe("bootExtensions", () => {
  it("fără cale configurată nu citește modul sigur (nicio interogare în bază) și raportează «none»", async () => {
    const readSafeMode = vi.fn(async () => false);
    const report = await bootExtensions({ dir: null, coreVersion: "0.1.0", readSafeMode });
    expect(report.mode).toBe("none");
    expect(readSafeMode).not.toHaveBeenCalled();
  });

  it("încarcă extensiile când modul sigur e oprit", async () => {
    const dir = makeExtension();
    const report = await bootExtensions({
      dir,
      coreVersion: "0.1.0",
      readSafeMode: async () => false,
    });
    expect(report.mode).toBe("active");
    expect(eventHandlers("order.placed")).toHaveLength(1);
  });

  it("modul sigur pornit: nimic nu se încarcă", async () => {
    const dir = makeExtension();
    const report = await bootExtensions({
      dir,
      coreVersion: "0.1.0",
      readSafeMode: async () => true,
    });
    expect(report.mode).toBe("safe");
    expect(eventHandlers("order.placed")).toHaveLength(0);
  });

  it("dacă modul sigur nu se poate citi (bază indisponibilă), extensiile se încarcă oricum: nu blochează pornirea", async () => {
    const dir = makeExtension();
    const report = await bootExtensions({
      dir,
      coreVersion: "0.1.0",
      readSafeMode: async () => {
        throw new Error("bază indisponibilă");
      },
    });
    expect(report.mode).toBe("active");
  });

  it("a doua pornire în același proces nu reîncarcă (ex. reîncărcarea la cald)", async () => {
    const dir = makeExtension();
    const first = await bootExtensions({
      dir,
      coreVersion: "0.1.0",
      readSafeMode: async () => false,
    });
    const second = await bootExtensions({
      dir,
      coreVersion: "0.1.0",
      readSafeMode: async () => true,
    });
    expect(second).toBe(first);
    expect(eventHandlers("order.placed")).toHaveLength(1);
  });
});
