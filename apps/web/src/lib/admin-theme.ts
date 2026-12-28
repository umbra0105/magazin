import type { CSSProperties } from "react";
import {
  adminThemeSource,
  adminThemeStyle,
  configFromPreset,
  DEFAULT_PRESET,
  STONE_WATER_STYLE,
  storefrontThemeOf,
} from "@ecom/core";
import { getBranding, getSettings } from "./services";

/**
 * Culorile și colțurile suprafeței de administrare (și ale autentificării și instalării): derivate din tema activă a
 * magazinului («Setări» → «Aspect»). Serviciile au cache invalidat la salvare, deci o schimbare apare la pagina următoare.
 */
export async function getAdminStyle(): Promise<CSSProperties> {
  const settings = getSettings();
  const [branding, { theme }, { stoneWater }] = await Promise.all([
    getBranding().getConfig(),
    settings.getGroup("appearance"),
    settings.getGroup("themeStyles"),
  ]);
  return adminThemeStyle(
    adminThemeSource(branding, storefrontThemeOf(theme), stoneWater),
  ) as CSSProperties;
}

/** Fără setări (bază nemigrată, la instalare): presetul implicit. */
export function defaultAdminStyle(): CSSProperties {
  return adminThemeStyle(
    adminThemeSource(configFromPreset(DEFAULT_PRESET), "default", STONE_WATER_STYLE),
  ) as CSSProperties;
}
