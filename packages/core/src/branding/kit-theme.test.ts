import { describe, expect, it } from "vitest";
import { contrastRatio } from "./contrast";
import { renderThemeCss } from "./css";
import { PRESETS, configFromPreset } from "./presets";
import {
  EXTRA_COLOR_TOKENS,
  PRESET_KEYS,
  STANDARD_PRESET_KEYS,
  brandingConfigSchema,
} from "./tokens";

/** `#rrggbb` pentru `color-mix(in srgb, culoare 35%, fundal)`: suprafața gri a cardurilor (storefront-tokens.css). */
function mixed(bg: string, other: string, share = 0.35): string {
  const channel = (hex: string, index: number) => Number.parseInt(hex.slice(index, index + 2), 16);
  const part = (index: number) =>
    Math.round(channel(bg, index) * (1 - share) + channel(other, index) * share)
      .toString(16)
      .padStart(2, "0");
  return `#${part(1)}${part(3)}${part(5)}`;
}

describe("presetul kitului («atelier»)", () => {
  const { colors, extra, fonts, shape } = PRESETS.atelier;

  it("nu apare printre presetele instalării standard", () => {
    expect([...STANDARD_PRESET_KEYS]).toEqual(["minimal", "bold", "editorial"]);
    expect([...PRESET_KEYS]).toContain("atelier");
  });

  it("are culorile aprobate, literele Newsreader și Manrope și butoane pastilă", () => {
    expect(colors.light).toMatchObject({
      bg: "#ffffff",
      fg: "#17222e",
      border: "#e2e5e9",
      primary: "#12324f",
      primaryFg: "#ffffff",
    });
    expect(extra).toMatchObject({
      hover: "#0b74c4",
      detail: "#a8865a",
      night: "#17130f",
      footer: "#0c1a29",
    });
    expect(fonts).toEqual({ heading: "newsreader", body: "manrope" });
    expect(shape).toMatchObject({ button: "pill", headingWeight: 500 });
  });

  it("toate perechile text/fundal trec AA, inclusiv pe griul secțiunilor, la hover și pe secțiunile închise", () => {
    const c = colors.light;
    const e = extra;
    if (!e) throw new Error("presetul kitului trebuie să aibă culorile în plus");
    const card = mixed(c.bg, c.border);
    const pairs: [string, string, string][] = [
      ["text pe fundal", c.fg, c.bg],
      ["text secundar pe gri", c.muted, card],
      ["legături (accent) pe gri", c.accent, card],
      ["titluri pe gri", c.primary, card],
      ["buton la hover (alb pe albastru)", c.primaryFg, e.hover],
      ["text pe saună", e.nightInk, e.night],
      ["text pe subsol", e.footerInk, e.footer],
    ];
    for (const [name, foreground, background] of pairs) {
      expect(contrastRatio(foreground, background), name).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe("culorile în plus în CSS-ul temei", () => {
  it("presetul kitului le emite, cu valorile presetului", () => {
    const css = renderThemeCss(configFromPreset("atelier"));
    expect(css).toContain("--kit-hover:#0b74c4");
    expect(css).toContain("--kit-detail:#a8865a");
    expect(css).toContain("--kit-night:#17130f");
    expect(css).toContain("--kit-footer:#0c1a29");
    expect(css).toContain("--heading-weight:500");
  });

  it("valorile schimbate din admin au întâietate", () => {
    const config = configFromPreset("atelier");
    const extra = { ...config.colors.extra!, hover: "#005a9c" };
    const css = renderThemeCss({ ...config, colors: { ...config.colors, extra } });
    expect(css).toContain("--kit-hover:#005a9c");
    expect(css).not.toContain("--kit-hover:#0b74c4");
  });

  it.each(STANDARD_PRESET_KEYS)("%s: nicio variabilă de kit (nimic schimbat)", (key) => {
    const config = configFromPreset(key);
    expect(config.colors).not.toHaveProperty("extra");
    expect(renderThemeCss(config)).not.toContain("--kit-");
  });

  it("schema primește doar culori hex, pentru fiecare cheie în plus", () => {
    const config = configFromPreset("atelier");
    expect(brandingConfigSchema.safeParse(config).success).toBe(true);
    for (const token of EXTRA_COLOR_TOKENS) {
      const bad = { ...config.colors.extra!, [token]: "red;}body{" };
      const parsed = brandingConfigSchema.safeParse({
        ...config,
        colors: { ...config.colors, extra: bad },
      });
      expect(parsed.success, token).toBe(false);
    }
  });
});
