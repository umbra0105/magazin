import { z } from "zod";
import { CUSTOM_CSS_MAX_LENGTH, validateCustomCss } from "./custom-css";

/**
 * Tokens de temă. Tot ce ajunge în CSS trece prin aceste scheme STRICTE: culori doar hex,
 * fonturi doar din lista permisă, rază din enum, fără chei necunoscute. Generatorul de CSS
 * (`css.ts`) nu interpolează niciodată text liber, deci din admin nu se poate injecta CSS.
 */

export const COLOR_TOKENS = [
  "bg",
  "fg",
  "muted",
  "border",
  "primary",
  "primaryFg",
  "accent",
  "success",
  "danger",
] as const;
export type ColorToken = (typeof COLOR_TOKENS)[number];

/** Nume variabile CSS (existente în globals.css). */
export const COLOR_CSS_VARS: Record<ColorToken, string> = {
  bg: "--color-bg",
  fg: "--color-fg",
  muted: "--color-muted",
  border: "--color-border",
  primary: "--color-primary",
  primaryFg: "--color-primary-fg",
  accent: "--color-accent",
  success: "--color-success",
  danger: "--color-danger",
};

/** `#rgb` sau `#rrggbb`, normalizat la `#rrggbb` minuscule. Niciun alt format de culoare. */
const hexColor = z
  .string()
  .regex(/^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/, "culoare invalidă: folosește #rgb sau #rrggbb")
  .transform((value) => {
    const hex = value.slice(1).toLowerCase();
    return `#${hex.length === 3 ? [...hex].map((c) => c + c).join("") : hex}`;
  });

const colorSet = z.strictObject({
  bg: hexColor,
  fg: hexColor,
  muted: hexColor,
  border: hexColor,
  primary: hexColor,
  primaryFg: hexColor,
  accent: hexColor,
  success: hexColor,
  danger: hexColor,
});
export type ColorSet = z.output<typeof colorSet>;

/**
 * Culorile în plus ale unui kit de aspect (hover, detalii, secțiunile închise, subsolul). Doar presetele de kit le au; la
 * presetele standard lipsesc, iar CSS-ul temei rămâne neschimbat.
 */
export const EXTRA_COLOR_TOKENS = [
  "hover",
  "detail",
  "night",
  "nightInk",
  "footer",
  "footerInk",
] as const;
export type ExtraColorToken = (typeof EXTRA_COLOR_TOKENS)[number];

export const EXTRA_COLOR_CSS_VARS: Record<ExtraColorToken, string> = {
  hover: "--kit-hover",
  detail: "--kit-detail",
  night: "--kit-night",
  nightInk: "--kit-night-ink",
  footer: "--kit-footer",
  footerInk: "--kit-footer-ink",
};

const extraColorSet = z.strictObject({
  hover: hexColor,
  detail: hexColor,
  night: hexColor,
  nightInk: hexColor,
  footer: hexColor,
  footerInk: hexColor,
});
export type ExtraColorSet = z.output<typeof extraColorSet>;

/** Fonturile permise. `cssVar` = variabila declarată în `apps/web/src/lib/fonts.ts` cu next/font. */
export const FONT_FAMILIES = {
  inter: { label: "Inter", cssVar: "--font-inter", kind: "sans" },
  manrope: { label: "Manrope", cssVar: "--font-manrope", kind: "sans" },
  montserrat: { label: "Montserrat", cssVar: "--font-montserrat", kind: "sans" },
  openSans: { label: "Open Sans", cssVar: "--font-open-sans", kind: "sans" },
  lora: { label: "Lora", cssVar: "--font-lora", kind: "serif" },
  playfairDisplay: { label: "Playfair Display", cssVar: "--font-playfair-display", kind: "serif" },
  newsreader: { label: "Newsreader", cssVar: "--font-newsreader", kind: "serif" },
} as const;
export type FontKey = keyof typeof FONT_FAMILIES;
export const FONT_KEYS = Object.keys(FONT_FAMILIES) as [FontKey, ...FontKey[]];

export const RADIUS_VALUES = {
  none: "0",
  sm: "0.25rem",
  md: "0.5rem",
  lg: "0.75rem",
  xl: "1rem",
} as const;
export type RadiusKey = keyof typeof RADIUS_VALUES;
export const RADIUS_KEYS = Object.keys(RADIUS_VALUES) as [RadiusKey, ...RadiusKey[]];

/** Presetele instalării standard, alese din lista «Aspect» și din asistent. */
export const STANDARD_PRESET_KEYS = ["minimal", "bold", "editorial"] as const;
/** Toate presetele: cele standard și cele ale kiturilor de aspect (alese prin kit, nu din listă). */
export const PRESET_KEYS = [...STANDARD_PRESET_KEYS, "atelier"] as const;
export type PresetKey = (typeof PRESET_KEYS)[number];

/**
 * Forma vitrinei, proprietate a presetului (nu a coloanei din `Branding`): fiecare valoare e o cheie într-un tabel fix, deci în CSS
 * ajung doar șirurile de mai jos, niciodată text liber. Componentele din `@ecom/ui` citesc doar variabilele rezultate.
 */
export const BUTTON_SHAPES = {
  pill: "9999px",
  round: "var(--radius)",
  square: "0.125rem",
} as const;
export type ButtonShape = keyof typeof BUTTON_SHAPES;
export const CARD_RADII = { sm: "0.25rem", md: "0.75rem", lg: "1.25rem", xl: "1.5rem" } as const;
export type CardRadius = keyof typeof CARD_RADII;
export const HEADING_TRACKING = { normal: "0", tight: "-0.02em", tighter: "-0.035em" } as const;
export type HeadingTracking = keyof typeof HEADING_TRACKING;
export type HeadingWeight = 500 | 600 | 700 | 800;
/** Cât de întunecat e stratul de pe fotografia din hero, în procente (text alb peste: contrast AA pe orice imagine). */
export type HeroScrim = 45 | 55 | 65;

export interface PresetShape {
  button: ButtonShape;
  card: CardRadius;
  headingWeight: HeadingWeight;
  headingTracking: HeadingTracking;
  heroScrim: HeroScrim;
}

/** URL de imagine: https absolut sau cale locală, fără caractere care ar putea ieși dintr-un atribut/URL. */
const assetUrl = z
  .string()
  .max(2048)
  .refine(
    (value) => /^https:\/\/[^\s"'<>()\\]+$/.test(value) || /^\/(?!\/)[^\s"'<>()\\]*$/.test(value),
    "URL invalid: folosește https://... sau o cale locală care începe cu /",
  );

export const brandingConfigSchema = z.strictObject({
  preset: z.enum(PRESET_KEYS),
  colors: z.strictObject({ light: colorSet, dark: colorSet, extra: extraColorSet.optional() }),
  fonts: z.strictObject({ heading: z.enum(FONT_KEYS), body: z.enum(FONT_KEYS) }),
  radius: z.enum(RADIUS_KEYS),
  /** Forma butoanelor și rotunjirea cardurilor alese de proprietar; lipsă = cele ale presetului. */
  shape: z
    .strictObject({
      button: z.enum(Object.keys(BUTTON_SHAPES) as [ButtonShape, ...ButtonShape[]]),
      card: z.enum(Object.keys(CARD_RADII) as [CardRadius, ...CardRadius[]]),
    })
    .optional(),
  /** Dacă e pornit, paleta `dark` se aplică automat când vizitatorul are tema întunecată în sistem. */
  darkMode: z.boolean(),
  logoUrl: assetUrl.nullable(),
  faviconUrl: assetUrl.nullable(),
  ogImageUrl: assetUrl.nullable(),
  /** CSS personalizat (Nivel 2): singurul text liber din temă; validat strict și împachetat în selectorul vitrinei (`custom-css.ts`). */
  customCss: z
    .string()
    .max(CUSTOM_CSS_MAX_LENGTH, `CSS-ul depășește ${CUSTOM_CSS_MAX_LENGTH} de caractere`)
    .superRefine((value, ctx) => {
      const result = validateCustomCss(value);
      if (!result.ok)
        ctx.addIssue({ code: "custom", message: result.message, params: { code: result.code } });
    })
    .nullish()
    .transform((value) => value ?? ""),
});
export type BrandingConfig = z.output<typeof brandingConfigSchema>;
