import type { BrandingConfig, ColorSet, PresetKey, PresetShape } from "./tokens";

interface Preset {
  label: string;
  colors: { light: ColorSet; dark: ColorSet };
  fonts: BrandingConfig["fonts"];
  radius: BrandingConfig["radius"];
  /** Forma vitrinei (butoane, carduri, titluri, strat pe fotografie): tokeni derivați, vezi `tokens.ts`. */
  shape: PresetShape;
}

/**
 * Cele 3 presets (planul de design: `docs/21-referinte-vitrina.md` §2). Toate trec verificarea de contrast AA, inclusiv pe
 * suprafața cardurilor (testată în `branding.test.ts` și `storefront-shape.test.ts`). **Minimal** e presetul implicit și
 * poartă direcția «echilibrat»: pagină luminoasă, carduri mari, butoane pastilă, o singură familie de font pe greutăți.
 */
export const PRESETS: Record<PresetKey, Preset> = {
  minimal: {
    label: "Minimal",
    colors: {
      light: {
        bg: "#ffffff",
        fg: "#12171c",
        muted: "#55606b",
        border: "#dfe5ea",
        primary: "#0b5cad",
        primaryFg: "#ffffff",
        accent: "#0e7490",
        success: "#15803d",
        danger: "#b91c1c",
      },
      dark: {
        bg: "#0d1217",
        fg: "#f1f5f8",
        muted: "#9aa6b1",
        border: "#25303a",
        primary: "#5aa9f2",
        primaryFg: "#08121c",
        accent: "#4fd1e0",
        success: "#4ade80",
        danger: "#f87171",
      },
    },
    fonts: { heading: "manrope", body: "manrope" },
    radius: "lg",
    shape: {
      button: "pill",
      card: "xl",
      headingWeight: 700,
      headingTracking: "tight",
      heroScrim: 55,
    },
  },
  bold: {
    label: "Bold",
    colors: {
      light: {
        bg: "#f4f7fb",
        fg: "#111827",
        muted: "#4b5563",
        border: "#cdd6e2",
        primary: "#c2410c",
        primaryFg: "#ffffff",
        accent: "#0f766e",
        success: "#15803d",
        danger: "#b91c1c",
      },
      dark: {
        bg: "#0b1220",
        fg: "#f9fafb",
        muted: "#9ca3af",
        border: "#1f2937",
        primary: "#fb923c",
        primaryFg: "#1c1917",
        accent: "#2dd4bf",
        success: "#4ade80",
        danger: "#f87171",
      },
    },
    fonts: { heading: "montserrat", body: "openSans" },
    radius: "lg",
    shape: {
      button: "round",
      card: "lg",
      headingWeight: 800,
      headingTracking: "tighter",
      heroScrim: 65,
    },
  },
  editorial: {
    label: "Editorial",
    colors: {
      light: {
        bg: "#f6f7f9",
        fg: "#151a26",
        muted: "#525a6b",
        border: "#dde1e8",
        primary: "#1b2a49",
        primaryFg: "#ffffff",
        accent: "#8a5d0b",
        success: "#166534",
        danger: "#991b1b",
      },
      dark: {
        bg: "#12151d",
        fg: "#eef0f4",
        muted: "#a0a8b8",
        border: "#2b3140",
        primary: "#e6eaf2",
        primaryFg: "#12151d",
        accent: "#e2b45a",
        success: "#86efac",
        danger: "#fca5a5",
      },
    },
    fonts: { heading: "playfairDisplay", body: "inter" },
    radius: "sm",
    shape: {
      button: "square",
      card: "sm",
      headingWeight: 600,
      headingTracking: "normal",
      heroScrim: 45,
    },
  },
};

export const DEFAULT_PRESET: PresetKey = "minimal";

/** Configurația completă a unui preset, fără logo/favicon/OG (se setă din admin). */
export function configFromPreset(key: PresetKey): BrandingConfig {
  const preset = PRESETS[key];
  return {
    preset: key,
    colors: structuredClone(preset.colors),
    fonts: { ...preset.fonts },
    radius: preset.radius,
    darkMode: false,
    logoUrl: null,
    faviconUrl: null,
    ogImageUrl: null,
    customCss: "",
  };
}

/** Negrul și albul derivării culorilor din admin (`admin-theme.ts`): hex-urile sunt permise doar aici și în fișierul de tokeni. */
export const ADMIN_POLES = { black: "#000000", white: "#ffffff" } as const;

/**
 * Culorile de stare ale adminului (docs/17 §2.2): fixe, nu urmează magazinul. Aceleași valori ca în
 * `packages/ui/src/styles/admin-tokens.css`; `admin-theme.test.ts` citește fișierul și pică dacă diverg.
 */
export const ADMIN_STATUS_TONES = {
  light: {
    info: { bg: "#eff3ff", fg: "#2a4fa8" },
    success: { bg: "#e8f7ee", fg: "#1b6b43" },
    warning: { bg: "#fff3e0", fg: "#8a5300" },
    problem: { bg: "#fdecec", fg: "#a62b2b" },
  },
  dark: {
    info: { bg: "#1c2742", fg: "#afc6ff" },
    success: { bg: "#12301f", fg: "#8ee0b0" },
    warning: { bg: "#3a2a0f", fg: "#f2c070" },
    problem: { bg: "#3b1717", fg: "#ffa3a3" },
  },
} as const;

/**
 * Colțurile unei teme de aspect, pentru admin: la «Piatră și apă» aceeași rază peste tot, cea din foaia temei
 * (`apps/web/src/themes/stone-water/theme.css`, `--th-radius`; un test le compară).
 */
export const THEME_SHAPES = {
  "stone-water": { button: "2px", card: "2px", field: "2px", search: "2px" },
} as const;

/** Culorile, literele și colțurile cu care pornește fiecare temă în afară de cea implicită. */
export const THEME_STYLE_DEFAULTS = {
  "stone-water": {
    colors: {
      light: {
        bg: "#f1f1ee",
        fg: "#22292b",
        muted: "#4d5659",
        border: "#d3d6d2",
        primary: "#4a7580",
        primaryFg: "#ffffff",
        accent: "#3a616b",
        success: "#2a5f44",
        danger: "#97291f",
      },
      dark: {
        bg: "#161b1d",
        fg: "#f1f1ee",
        muted: "#c2cbcc",
        border: "#2e383b",
        primary: "#a5cbd2",
        primaryFg: "#101618",
        accent: "#a5cbd2",
        success: "#7fc9a0",
        danger: "#f0958b",
      },
    },
    fonts: { heading: "cormorantGaramond", body: "instrumentSans" },
    radius: "none",
    darkMode: false,
  },
} as const satisfies Record<
  string,
  Pick<BrandingConfig, "colors" | "fonts" | "radius" | "darkMode">
>;
