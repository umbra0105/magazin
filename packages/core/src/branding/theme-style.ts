import { z } from "zod";
import { cmsThemeTextsRo } from "@ecom/shared/cms-texts-ro";
import { isSafeLink } from "@ecom/shared/safe-link";
import { THEME_STYLE_DEFAULTS } from "./presets";
import { FONT_KEYS, RADIUS_KEYS, colorSet, type BrandingConfig } from "./tokens";

/**
 * Stilul unei teme de aspect (alta decât cea implicită) și conținutul comun al antetului și subsolului acestor teme. Tema
 * implicită folosește doar `Branding`: nimic de aici nu o atinge.
 */
export const themeStyleSchema = z.strictObject({
  colors: z.strictObject({ light: colorSet, dark: colorSet }),
  fonts: z.strictObject({ heading: z.enum(FONT_KEYS), body: z.enum(FONT_KEYS) }),
  radius: z.enum(RADIUS_KEYS),
  darkMode: z.boolean(),
});
export type ThemeStyle = z.output<typeof themeStyleSchema>;

export const STONE_WATER_STYLE: ThemeStyle = themeStyleSchema.parse(
  THEME_STYLE_DEFAULTS["stone-water"],
);

const short = (max: number) =>
  z
    .string({ error: "Valoare invalidă." })
    .trim()
    .max(max, { error: `Cel mult ${max} de caractere.` });
const mediaId = z.string().max(40, { error: "Imagine invalidă." }).nullable();

export const themeContentSchema = z.strictObject({
  logoMediaId: mediaId,
  /** Logo-ul pentru fond închis (antetul peste fotografie, subsolul). */
  logoOnDarkMediaId: mediaId,
  headerCtaLabel: short(40),
  headerCtaHref: short(500).refine((value) => value === "" || isSafeLink(value), {
    error: "Folosește o cale din magazin (/pagina) sau o adresă https://",
  }),
  footerIntro: short(400),
  footerNavTitle: short(40),
  footerInfoTitle: short(40),
  footerLegalTitle: short(40),
});
export type ThemeContent = z.output<typeof themeContentSchema>;

export const DEFAULT_THEME_CONTENT: ThemeContent = {
  logoMediaId: null,
  logoOnDarkMediaId: null,
  ...cmsThemeTextsRo,
};

/** `Branding` cu culorile și literele temei; restul (imagini de brand, CSS personalizat) rămâne al magazinului. */
export function themedBranding(branding: BrandingConfig, style: ThemeStyle): BrandingConfig {
  return { ...branding, ...style };
}
