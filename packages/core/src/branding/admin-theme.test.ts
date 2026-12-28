import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  adminPalettePairs,
  adminShape,
  adminThemeSource,
  adminThemeStyle,
  deriveAdminPalette,
} from "./admin-theme";
import { contrastRatio } from "./contrast";
import { ADMIN_STATUS_TONES, DEFAULT_PRESET, PRESETS, configFromPreset } from "./presets";
import { STONE_WATER_STYLE } from "./theme-style";
import { BUTTON_SHAPES, CARD_RADII, RADIUS_VALUES, type ColorSet } from "./tokens";

/**
 * Culorile și colțurile adminului vin din magazin (decizia utilizatorului, 2026-12-28; docs/17 §2): din cele 7 culori ale temei
 * active se derivă toate nuanțele, iar textul rămâne citibil la ORICE culoare (4,5:1; contururi și focus 3:1). Culorile de stare
 * (succes, atenție, eroare, informare) rămân fixe.
 */
const failures = (colors: ColorSet): string[] =>
  adminPalettePairs(deriveAdminPalette(colors))
    .filter(([, fg, bg, min]) => contrastRatio(fg, bg) < min)
    .map(([name, fg, bg, min]) => `${name}: ${fg} pe ${bg} sub ${min}`);

const colorSetOf = (values: readonly string[]): ColorSet => {
  const [bg, fg, muted, border, primary, primaryFg, accent] = values as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  return { bg, fg, muted, border, primary, primaryFg, accent, success: accent, danger: accent };
};

/** Generator determinist (mulberry32): aceleași palete la fiecare rulare. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hexOf = (n: number): string => `#${n.toString(16).padStart(6, "0")}`;

describe("contrastul la orice culoare", () => {
  it("presetele și tema «Piatră și apă», în ambele teme", () => {
    const sets = [
      ...Object.values(PRESETS).flatMap((preset) => [preset.colors.light, preset.colors.dark]),
      STONE_WATER_STYLE.colors.light,
      STONE_WATER_STYLE.colors.dark,
    ];
    for (const colors of sets) expect(failures(colors)).toEqual([]);
  });

  it("culori extreme: totul alb, totul negru, culori pure, griuri de mijloc", () => {
    const extremes = [
      "#000000",
      "#ffffff",
      "#ff0000",
      "#00ff00",
      "#0000ff",
      "#ffff00",
      "#00ffff",
      "#ff00ff",
      "#767676",
      "#777777",
      "#808080",
    ];
    for (const one of extremes) {
      expect(failures(colorSetOf(Array(7).fill(one))), one).toEqual([]);
      for (const other of extremes) {
        // fundalul dintr-o culoare, restul din alta
        expect(
          failures(colorSetOf([one, other, other, other, other, other, other])),
          `${one}/${other}`,
        ).toEqual([]);
        // acțiunea în culoarea fundalului
        expect(
          failures(colorSetOf([one, other, other, other, one, one, one])),
          `acțiune ${one}`,
        ).toEqual([]);
      }
    }
  });

  it("toate griurile ca fundal", () => {
    for (let v = 0; v < 256; v += 1) {
      const gray = hexOf((v << 16) | (v << 8) | v);
      expect(failures(colorSetOf(Array(7).fill(gray))), gray).toEqual([]);
    }
  });

  it("5.000 de palete aleatoare (sămânță fixă)", () => {
    const next = random(20261228);
    const color = () => hexOf(Math.floor(next() * 0x1000000));
    const bad: string[] = [];
    for (let i = 0; i < 5_000; i += 1) {
      const values = Array.from({ length: 7 }, color);
      if (failures(colorSetOf(values)).length > 0) bad.push(values.join(" "));
    }
    expect(bad).toEqual([]);
    // Calcul pur, dar greu: cu toți lucrătorii porniți trece de cele 5 s implicite.
  }, 60_000);

  it("verificarea chiar prinde o pereche necitibilă", () => {
    const palette = deriveAdminPalette(configFromPreset(DEFAULT_PRESET).colors.light);
    const broken = { ...palette, ink: palette.bg };
    expect(adminPalettePairs(broken).some(([, fg, bg, min]) => contrastRatio(fg, bg) < min)).toBe(
      true,
    );
  });
});

describe("ce ia adminul din culorile magazinului", () => {
  const minimal = PRESETS.minimal.colors.light;

  it("fundalul paginii, butonul principal și textul lui sunt ale magazinului", () => {
    const palette = deriveAdminPalette(minimal);
    expect(palette.bg).toBe(minimal.bg);
    expect(palette.act).toBe(minimal.primary);
    expect(palette.actInk).toBe(minimal.primaryFg);
    expect(palette.ink).toBe(minimal.fg);
  });

  it("un text de buton necitibil pe culoarea magazinului e înlocuit", () => {
    const palette = deriveAdminPalette({ ...minimal, primary: "#ffe45c", primaryFg: "#ffffff" });
    expect(palette.act).toBe("#ffe45c");
    expect(contrastRatio(palette.actInk, "#ffe45c")).toBeGreaterThanOrEqual(4.5);
  });

  it("culorile de stare rămân fixe: succesul și eroarea magazinului nu ajung în admin", () => {
    const palette = deriveAdminPalette({ ...minimal, success: "#ff00ff", danger: "#00ff00" });
    expect(palette.okBg).toBe(ADMIN_STATUS_TONES.light.success.bg);
    expect(palette.badBg).toBe(ADMIN_STATUS_TONES.light.problem.bg);
    expect(palette.ok).toBe(ADMIN_STATUS_TONES.light.success.fg);
    expect(palette.bad).toBe(ADMIN_STATUS_TONES.light.problem.fg);
  });

  it("culorile de stare fixe sunt cele din fișierul de tokeni", () => {
    const css = readFileSync(
      new URL("../../../ui/src/styles/admin-tokens.css", import.meta.url),
      "utf8",
    );
    for (const tone of ["info", "success", "warning", "problem"] as const) {
      for (const part of ["bg", "fg"] as const) {
        const pair = `--tone-${tone}-${part}: light-dark(${ADMIN_STATUS_TONES.light[tone][part]}, ${ADMIN_STATUS_TONES.dark[tone][part]});`;
        expect(css, pair).toContain(pair);
      }
    }
  });
});

describe("stilul inline al suprafeței de administrare", () => {
  const branding = configFromPreset("minimal");
  const source = adminThemeSource(branding, "default", STONE_WATER_STYLE);
  const style = adminThemeStyle(source);
  const light = deriveAdminPalette(branding.colors.light);
  const dark = deriveAdminPalette(branding.colors.dark);

  it("fiecare culoare are perechea ei deschisă și închisă, din culorile magazinului", () => {
    expect(style["--surface-page"]).toBe(`light-dark(${light.bg}, ${dark.bg})`);
    expect(style["--action"]).toBe(`light-dark(${light.act}, ${dark.act})`);
    expect(style["--action-fg"]).toBe(`light-dark(${light.actInk}, ${dark.actInk})`);
    expect(style["--link"]).toBe(`light-dark(${light.link}, ${dark.link})`);
    expect(style["--brand-light"]).toBe(light.focus);
    expect(style["--brand-dark"]).toBe(dark.focus);
  });

  it("tema întunecată a adminului folosește culorile «dark» chiar dacă vitrina nu are temă întunecată", () => {
    expect(branding.darkMode).toBe(false);
    expect(style["--surface-page"]).toContain(dark.bg);
  });

  it("orice valoare din stil e o culoare, o pereche de culori sau o rază din tabelele fixe", () => {
    const hex = "#[0-9a-f]{6}";
    const allowed = new RegExp(`^(${hex}|light-dark\\(${hex}, ${hex}\\)|0|[0-9.]+rem|2px|9999px)$`);
    for (const [name, value] of Object.entries(style)) {
      expect(value, name).toMatch(allowed);
    }
  });

  it("fiecare variabilă din stil există în fișierul de tokeni (nimic scris pe lângă)", () => {
    const css = readFileSync(
      new URL("../../../ui/src/styles/admin-tokens.css", import.meta.url),
      "utf8",
    );
    for (const name of Object.keys(style)) expect(css, name).toContain(`${name}:`);
  });

  it("schimbarea culorii principale în «Aspect» ajunge în admin", () => {
    const changed = {
      ...branding,
      colors: { ...branding.colors, light: { ...branding.colors.light, primary: "#7b2d8e" } },
    };
    const next = adminThemeStyle(adminThemeSource(changed, "default", STONE_WATER_STYLE));
    expect(next["--action"]).toContain("#7b2d8e");
    expect(style["--action"]).not.toContain("#7b2d8e");
  });

  it("cu tema «Piatră și apă» aleasă, culorile sunt ale temei, nu cele clasice", () => {
    const themed = adminThemeSource(branding, "stone-water", STONE_WATER_STYLE);
    expect(themed.colors).toEqual(STONE_WATER_STYLE.colors);
    expect(adminThemeStyle(themed)["--action"]).toContain(STONE_WATER_STYLE.colors.light.primary);
  });
});

describe("colțurile adminului vin din magazin", () => {
  const shapeOf = (preset: keyof typeof PRESETS) =>
    adminShape(adminThemeSource(configFromPreset(preset), "default", STONE_WATER_STYLE));

  it("presetul implicit: butoane și căutare pastilă, carduri mari, câmpuri cu raza magazinului", () => {
    expect(shapeOf("minimal")).toEqual({
      button: BUTTON_SHAPES.pill,
      card: CARD_RADII.xl,
      field: RADIUS_VALUES.lg,
      search: BUTTON_SHAPES.pill,
    });
  });

  it("«Bold»: butoanele rotunjite iau raza magazinului", () => {
    expect(shapeOf("bold")).toEqual({
      button: RADIUS_VALUES.lg,
      card: CARD_RADII.lg,
      field: RADIUS_VALUES.lg,
      search: BUTTON_SHAPES.pill,
    });
  });

  it("«Editorial»: colțuri drepte, și la căutare", () => {
    expect(shapeOf("editorial")).toEqual({
      button: BUTTON_SHAPES.square,
      card: CARD_RADII.sm,
      field: RADIUS_VALUES.sm,
      search: BUTTON_SHAPES.square,
    });
  });

  it("raza aleasă în «Aspect» ajunge la câmpuri", () => {
    const config = { ...configFromPreset("minimal"), radius: "none" as const };
    expect(adminShape(adminThemeSource(config, "default", STONE_WATER_STYLE)).field).toBe("0");
  });

  it("«Piatră și apă»: aceeași rază ca în tema vitrinei, peste tot", () => {
    const css = readFileSync(
      new URL("../../../../apps/web/src/themes/stone-water/theme.css", import.meta.url),
      "utf8",
    );
    const radius = /--th-radius:\s*([^;]+);/.exec(css)?.[1]?.trim();
    expect(radius).toBe("2px");
    const shape = adminShape(
      adminThemeSource(configFromPreset("minimal"), "stone-water", STONE_WATER_STYLE),
    );
    expect(shape).toEqual({ button: radius, card: radius, field: radius, search: radius });
  });
});
