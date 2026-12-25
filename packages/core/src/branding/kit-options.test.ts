import { describe, expect, it } from "vitest";
import { createFakeCache } from "../test-utils/fake-cache";
import { BrandingService, type BrandingRow, type BrandingStore } from "./branding-service";
import { checkContrast } from "./contrast";
import { renderThemeCss } from "./css";
import { configFromPreset } from "./presets";

/** Ce își poate schimba proprietarul la un kit: forma butoanelor și a cardurilor, culorile în plus, cu avertisment. */
function service() {
  let row: BrandingRow | null = null;
  const store: BrandingStore = {
    load: async () => row,
    save: async (next) => {
      row = JSON.parse(JSON.stringify(next)) as BrandingRow;
    },
  };
  return new BrandingService(store, createFakeCache().cache);
}

describe("forma butoanelor și a cardurilor", () => {
  it("fără alegere, CSS-ul e al presetului; cu alegere, se salvează și se aplică", async () => {
    const branding = service();
    const base = configFromPreset("atelier");
    await branding.save(base);
    expect((await branding.getConfig()).shape).toBeUndefined();
    expect(renderThemeCss(base)).toContain("--radius-button:9999px;--radius-card:1.25rem");
    await branding.save({ ...base, shape: { button: "square", card: "sm" } });
    const saved = await branding.getConfig();
    expect(saved.shape).toEqual({ button: "square", card: "sm" });
    expect(saved.colors.extra).toEqual(base.colors.extra);
    expect(renderThemeCss(saved)).toContain("--radius-button:0.125rem;--radius-card:0.25rem");
  });

  it("o formă necunoscută e refuzată", async () => {
    const bad = { ...configFromPreset("atelier"), shape: { button: "stea", card: "sm" } };
    await expect(service().save(bad)).rejects.toThrow();
  });
});

describe("avertismentele de contrast pentru culorile în plus", () => {
  it("culorile kitului trec; unele alese greșit sunt semnalate", () => {
    const base = configFromPreset("atelier");
    expect(checkContrast(base)).toEqual([]);
    const extra = { ...base.colors.extra!, nightInk: "#333333", footerInk: "#111111" };
    const bad = { ...base, colors: { ...base.colors, extra: { ...extra, hover: "#eeeeee" } } };
    expect(
      checkContrast(bad)
        .map((warning) => warning.foreground)
        .sort(),
    ).toEqual(["bg", "footerInk", "nightInk"]);
  });

  it("presetele standard nu au verificări în plus", () => {
    const standard = configFromPreset("minimal");
    expect(standard.colors.extra).toBeUndefined();
    expect(checkContrast(standard)).toEqual([]);
  });
});
