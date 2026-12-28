/**
 * Culorile și colțurile adminului, derivate din tema magazinului (decizia utilizatorului, 2026-12-28; docs/17 §2). Din cele 7
 * culori ale temei active (fundal, text, text secundar, bordură, principală, text pe principală, accent) ies toate nuanțele,
 * separat pe tema deschisă și pe cea închisă. O culoare a magazinului rămâne neatinsă cât se citește; altfel e trasă spre negru
 * sau alb numai cât e nevoie (4,5:1 pentru text, 3:1 pentru contururi și focus). Culorile de stare rămân fixe.
 *
 * Funcții pure, fără acces la baza de date. Intrarea sunt culori deja validate de Zod (`#rrggbb`), deci în CSS ajung numai
 * culori și razele din tabelele fixe.
 */
import type { StorefrontTheme } from "../storefront/appearance";
import { contrastRatio, relativeLuminance } from "./contrast";
import { ADMIN_POLES, ADMIN_STATUS_TONES, PRESETS, THEME_SHAPES } from "./presets";
import type { ThemeStyle } from "./theme-style";
import {
  BUTTON_SHAPES,
  CARD_RADII,
  RADIUS_VALUES,
  type BrandingConfig,
  type ColorSet,
  type PresetKey,
} from "./tokens";

const channels = (hex: string): number[] =>
  [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));

/** La fel ca `color-mix(in srgb, a, b t)`, cu `t` între 0 și 1. */
function mix(a: string, b: string, t: number): string {
  const other = channels(b);
  return `#${channels(a)
    .map((value, i) =>
      Math.round(value + ((other[i] as number) - value) * t)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

/** Negru sau alb: cel care se citește mai bine pe fundal. */
const poleFor = (bg: string): string =>
  contrastRatio(ADMIN_POLES.black, bg) >= contrastRatio(ADMIN_POLES.white, bg)
    ? ADMIN_POLES.black
    : ADMIN_POLES.white;

/** Culoarea aleasă, trasă spre `pole` numai cât e nevoie ca să atingă pragul pe toate fundalurile. */
function readable(
  color: string,
  backgrounds: readonly string[],
  min: number,
  pole: string,
): string {
  for (let step = 0; step <= 50; step += 1) {
    const candidate = mix(color, pole, step / 50);
    if (backgrounds.every((bg) => contrastRatio(candidate, bg) >= min)) return candidate;
  }
  return pole;
}

export interface AdminPalette {
  bg: string;
  card: string;
  hover: string;
  tint: string;
  line: string;
  lineStrong: string;
  lineInput: string;
  ink: string;
  ink2: string;
  inkDisabled: string;
  act: string;
  actInk: string;
  actHover: string;
  actPressed: string;
  actEdge: string;
  focus: string;
  onFocus: string;
  link: string;
  kicker: string;
  chartPrev: string;
  neutralBg: string;
  neutral: string;
  infoBg: string;
  info: string;
  okBg: string;
  ok: string;
  warnBg: string;
  warn: string;
  badBg: string;
  bad: string;
}

export function deriveAdminPalette(colors: ColorSet): AdminPalette {
  const { bg, fg, muted, border, primary, primaryFg, accent } = colors;
  const pole = poleFor(bg);
  const away = pole === ADMIN_POLES.black ? ADMIN_POLES.white : ADMIN_POLES.black;

  // pagina: fundalul magazinului; doar un gri de mijloc e împins, ca să rămână loc pentru text și nuanțe
  let page = bg;
  for (let step = 1; step <= 50 && contrastRatio(pole, page) < 7; step += 1) {
    page = mix(bg, away, step / 50);
  }

  // suprafețele: ca pe vitrină (card = fundal + 35% bordură), oprite înainte să înghită textul
  const surface = (target: string, share: number): string => {
    for (let q = share; q > 0; q -= 0.02) {
      const candidate = mix(page, target, q);
      if (contrastRatio(pole, candidate) >= 6) return candidate;
    }
    return page;
  };
  let card = surface(border, 0.35);
  let hover = surface(border, 0.55);
  if (contrastRatio(card, page) < 1.07) card = surface(pole, 0.045);
  if (contrastRatio(hover, card) < 1.04) hover = surface(pole, 0.09);
  const tint = surface(primary, 0.12);
  const surfaces = [page, card, hover, tint];

  const ink = readable(fg, surfaces, 4.5, pole);
  const ink2 = readable(muted, surfaces, 4.5, pole);
  const actInk =
    contrastRatio(primaryFg, primary) >= 4.5
      ? primaryFg
      : contrastRatio(ink, primary) >= 4.5
        ? ink
        : poleFor(primary);
  // butonul apăsat se îndepărtează de culoarea textului lui, deci contrastul doar crește
  const further =
    relativeLuminance(actInk) > relativeLuminance(primary) ? ADMIN_POLES.black : ADMIN_POLES.white;
  const focus = readable(primary, [page, card], 3, pole);

  const tones = ADMIN_STATUS_TONES[pole === ADMIN_POLES.black ? "light" : "dark"];
  // nuanța fixă a stării, scrisă și direct pe pagină, nu doar pe fundalul ei
  const toneText = (tone: { bg: string; fg: string }) =>
    readable(tone.fg, [tone.bg, ...surfaces], 4.5, pole);

  return {
    bg: page,
    card,
    hover,
    tint,
    line: readable(border, [page, card], 1.2, pole),
    lineStrong: readable(border, [page, card], 1.5, pole),
    lineInput: readable(mix(page, ink, 0.45), [page, card], 3, pole),
    ink,
    ink2,
    inkDisabled: mix(page, ink2, 0.55),
    act: primary,
    actInk,
    actHover: mix(primary, further, 0.12),
    actPressed: mix(primary, further, 0.2),
    actEdge: readable(primary, [page], 3, pole),
    focus,
    onFocus: poleFor(focus),
    link: readable(primary, surfaces, 4.5, pole),
    kicker: readable(accent, surfaces, 4.5, pole),
    chartPrev: readable(accent, [page, card], 3, pole),
    neutralBg: hover,
    neutral: readable(muted, surfaces, 4.5, pole),
    infoBg: tones.info.bg,
    info: toneText(tones.info),
    okBg: tones.success.bg,
    ok: toneText(tones.success),
    warnBg: tones.warning.bg,
    warn: toneText(tones.warning),
    badBg: tones.problem.bg,
    bad: toneText(tones.problem),
  };
}

/** Toate perechile care trebuie să rămână citibile: `[nume, culoare, fundal, prag]`. */
export function adminPalettePairs(
  p: AdminPalette,
): [name: string, fg: string, bg: string, min: number][] {
  const surfaces = ["bg", "card", "hover", "tint"] as const;
  const pairs: [keyof AdminPalette, readonly (keyof AdminPalette)[], number][] = [
    ...(["ink", "ink2", "link", "kicker", "neutral", "info", "ok", "warn", "bad"] as const).map(
      (name) => [name, surfaces, 4.5] as [keyof AdminPalette, typeof surfaces, number],
    ),
    ["actInk", ["act", "actHover", "actPressed"], 4.5],
    ["onFocus", ["focus"], 4.5],
    ["neutral", ["neutralBg"], 4.5],
    ["info", ["infoBg"], 4.5],
    ["ok", ["okBg"], 4.5],
    ["warn", ["warnBg"], 4.5],
    ["bad", ["badBg"], 4.5],
    ["focus", ["bg", "card"], 3],
    ["lineInput", ["bg", "card"], 3],
    ["actEdge", ["bg"], 3],
    ["chartPrev", ["bg", "card"], 3],
  ];
  return pairs.flatMap(([fg, backgrounds, min]) =>
    backgrounds.map(
      (bg) => [`${fg} pe ${bg}`, p[fg], p[bg], min] as [string, string, string, number],
    ),
  );
}

/** De unde își ia adminul culorile și colțurile: tema activă a magazinului. */
export interface AdminThemeSource {
  theme: StorefrontTheme;
  preset: PresetKey;
  radius: BrandingConfig["radius"];
  colors: { light: ColorSet; dark: ColorSet };
}

export function adminThemeSource(
  branding: Pick<BrandingConfig, "preset" | "radius" | "colors">,
  theme: StorefrontTheme,
  stoneWater: ThemeStyle,
): AdminThemeSource {
  const style = theme === "stone-water" ? stoneWater : branding;
  return { theme, preset: branding.preset, radius: style.radius, colors: style.colors };
}

export interface AdminShape {
  button: string;
  card: string;
  field: string;
  search: string;
}

/** Colțurile: ale temei de aspect, altfel ale presetului (butoane, carduri) și raza aleasă în «Aspect» (câmpuri). */
export function adminShape(source: AdminThemeSource): AdminShape {
  if (source.theme !== "default") return { ...THEME_SHAPES[source.theme] };
  const shape = PRESETS[source.preset].shape;
  const field = RADIUS_VALUES[source.radius];
  const button = shape.button === "round" ? field : BUTTON_SHAPES[shape.button];
  return {
    button,
    card: CARD_RADII[shape.card],
    field,
    search: shape.button === "square" ? BUTTON_SHAPES.square : BUTTON_SHAPES.pill,
  };
}

/** Variabilele CSS puse inline pe suprafața adminului: fiecare culoare ca pereche `light-dark(deschis, închis)`. */
export function adminThemeStyle(source: AdminThemeSource): Record<string, string> {
  const light = deriveAdminPalette(source.colors.light);
  const dark = deriveAdminPalette(source.colors.dark);
  const both = (key: keyof AdminPalette) => `light-dark(${light[key]}, ${dark[key]})`;
  const tokens: [string, keyof AdminPalette][] = [
    ["--surface-page", "bg"],
    ["--surface-canvas", "bg"],
    ["--surface-subtle", "card"],
    ["--surface-hover", "hover"],
    ["--surface-tint", "tint"],
    ["--border-subtle", "line"],
    ["--border-control", "lineStrong"],
    ["--border-input", "lineInput"],
    ["--text-primary", "ink"],
    ["--text-secondary", "ink2"],
    ["--text-placeholder", "ink2"],
    ["--text-disabled", "inkDisabled"],
    ["--action", "act"],
    ["--action-hover", "actHover"],
    ["--action-pressed", "actPressed"],
    ["--action-fg", "actInk"],
    ["--action-edge", "actEdge"],
    ["--link", "link"],
    ["--on-brand", "onFocus"],
    ["--kicker", "kicker"],
    ["--chart-line", "focus"],
    ["--chart-prev", "chartPrev"],
    ["--tone-neutral-bg", "neutralBg"],
    ["--tone-neutral-fg", "neutral"],
    ["--tone-info-bg", "infoBg"],
    ["--tone-info-fg", "info"],
    ["--tone-success-bg", "okBg"],
    ["--tone-success-fg", "ok"],
    ["--tone-warning-bg", "warnBg"],
    ["--tone-warning-fg", "warn"],
    ["--tone-problem-bg", "badBg"],
    ["--tone-problem-fg", "bad"],
    ["--kpi-cyan", "card"],
    ["--kpi-green", "card"],
    ["--kpi-indigo", "card"],
    ["--kpi-peach", "card"],
  ];
  const shape = adminShape(source);
  return {
    ...Object.fromEntries(tokens.map(([name, key]) => [name, both(key)])),
    "--brand-light": light.focus,
    "--brand-dark": dark.focus,
    "--radius-button": shape.button,
    "--radius-card": shape.card,
    "--radius-field": shape.field,
    "--radius-search": shape.search,
  };
}
