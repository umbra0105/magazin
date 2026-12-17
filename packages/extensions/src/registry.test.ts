import { afterEach, describe, expect, it, vi } from "vitest";
import {
  REGISTRY_KEY,
  eventHandlers,
  extensionsState,
  filterEntries,
  installExtensions,
  resetExtensionsForTests,
} from "./registry";

afterEach(() => {
  resetExtensionsForTests();
});

const REPORT = {
  mode: "active" as const,
  dir: "/x",
  loadedAt: "2026-12-17T10:00:00.000Z",
  coreVersion: "0.1.0",
  loaded: [],
  disabled: [],
  ui: { overrides: [], blocks: [] },
};

describe("registrul pe globalThis (lecția claselor și a modulelor duplicate)", () => {
  it("cheia e un simbol global, nu o variabilă de modul", () => {
    expect(Symbol.keyFor(REGISTRY_KEY)).toBe("ecom.extensions.registry.v1");
    extensionsState();
    expect((globalThis as Record<symbol, unknown>)[REGISTRY_KEY]).toBeDefined();
  });

  it("două copii ale modulului văd ACELAȘI registru", async () => {
    const handler = vi.fn();
    installExtensions(REPORT, {
      events: [{ extension: "a", name: "order.placed", handler }],
      filters: [],
    });
    vi.resetModules();
    const copy = await import("./registry");
    // alt modul încărcat, aceeași stare
    expect(copy.eventHandlers("order.placed")).toHaveLength(1);
    expect(copy.eventHandlers("order.placed")[0]?.handler).toBe(handler);
    expect(copy.extensionsState().report?.mode).toBe("active");
  });

  it("o scriere din copia a doua se vede în prima", async () => {
    vi.resetModules();
    const copy = await import("./registry");
    copy.installExtensions(REPORT, {
      events: [],
      filters: [{ extension: "b", name: "storefront.tagline", fn: (v) => v }],
    });
    expect(filterEntries("storefront.tagline")).toHaveLength(1);
  });
});

describe("instalarea", () => {
  it("o a doua instalare înlocuiește complet prima (nu se adună)", () => {
    installExtensions(REPORT, {
      events: [{ extension: "a", name: "order.paid", handler: () => undefined }],
      filters: [],
    });
    installExtensions(REPORT, { events: [], filters: [] });
    expect(eventHandlers("order.paid")).toHaveLength(0);
  });

  it("fără nicio instalare nu există nicio extensie și starea e «none»", () => {
    expect(extensionsState().report).toBeNull();
    expect(eventHandlers("order.placed")).toEqual([]);
    expect(filterEntries("storefront.announcement")).toEqual([]);
  });

  it("listele returnate nu lasă pe nimeni să modifice registrul", () => {
    installExtensions(REPORT, {
      events: [{ extension: "a", name: "order.paid", handler: () => undefined }],
      filters: [],
    });
    const list = eventHandlers("order.paid") as unknown[];
    list.length = 0;
    expect(eventHandlers("order.paid")).toHaveLength(1);
  });
});
