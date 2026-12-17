import type { ComponentType } from "react";
import { extensionsState } from "@ecom/extensions";
import type { OverridableName, OverridePropsMap } from "./overridable";
import { EXTENSION_OVERRIDES } from "./overrides";

/**
 * Componenta de folosit: înlocuitoarea extensiei, dacă există una pentru nume și modul sigur nu e pornit; altfel originalul.
 * Modul sigur ocolește și înlocuirile (magazinul pornește «fără nicio extensie»), deși ele sunt incluse în imagine.
 */
export function resolveOverride<K extends OverridableName>(
  name: K,
  original: ComponentType<OverridePropsMap[K]>,
): ComponentType<OverridePropsMap[K]> {
  const replacement = EXTENSION_OVERRIDES[name] as ComponentType<OverridePropsMap[K]> | undefined;
  if (!replacement) return original;
  if (extensionsState().report?.mode === "safe") return original;
  return replacement;
}
