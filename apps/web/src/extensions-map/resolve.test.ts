import { afterEach, describe, expect, it, vi } from "vitest";
import { installExtensions, resetExtensionsForTests } from "@ecom/extensions";

afterEach(() => {
  resetExtensionsForTests();
  vi.resetModules();
  vi.doUnmock("./overrides");
});

const Original = () => null;
const Replacement = () => null;
const report = (mode: "none" | "safe" | "active") => ({
  mode,
  dir: "/x",
  loadedAt: "2026-12-17T10:00:00.000Z",
  coreVersion: "0.1.0",
  loaded: [],
  disabled: [],
  ui: { overrides: [], blocks: [] },
});

async function load(map: Record<string, unknown>) {
  vi.doMock("./overrides", () => ({ EXTENSION_OVERRIDES: map }));
  return (await import("./resolve")).resolveOverride;
}

describe("resolveOverride", () => {
  it("fără înlocuire întoarce exact componenta de bază", async () => {
    const resolveOverride = await load({});
    expect(resolveOverride("ProductCard", Original as never)).toBe(Original);
  });

  it("cu înlocuire pentru nume, o folosește", async () => {
    const resolveOverride = await load({ ProductCard: Replacement });
    installExtensions(report("active"), { events: [], filters: [] });
    expect(resolveOverride("ProductCard", Original as never)).toBe(Replacement);
    expect(resolveOverride("StoreFooter", Original as never)).toBe(Original);
  });

  it("modul sigur ocolește înlocuirile (magazinul pornește fără nicio extensie)", async () => {
    const resolveOverride = await load({ ProductCard: Replacement });
    installExtensions(report("safe"), { events: [], filters: [] });
    expect(resolveOverride("ProductCard", Original as never)).toBe(Original);
  });

  it("harta din depozit e goală: nicio înlocuire fără generator", async () => {
    const { EXTENSION_OVERRIDES } = await import("./overrides");
    expect(Object.keys(EXTENSION_OVERRIDES)).toEqual([]);
  });
});
