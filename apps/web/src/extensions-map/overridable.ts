/**
 * Componentele vitrinei pe care o extensie de interfață le poate ÎNLOCUI (Faza 19): o listă ÎNCHISĂ. Înlocuitoarea primește exact
 * aceleași proprietăți ca originalul (doar valori de afișat, niciodată prețul de achiziție sau alte date interzise) și se include la
 * `next build`, deci cere o imagine proprie a clientului. Fără folder de înlocuiri, harta e goală și vitrina rămâne identică.
 */
import type { ComponentType } from "react";
import type { ProductCardProps } from "@ecom/ui";
import type { StoreFooterProps } from "@/components/storefront/store-footer";

export const OVERRIDABLE_COMPONENTS = ["ProductCard", "StoreFooter"] as const;
export type OverridableName = (typeof OVERRIDABLE_COMPONENTS)[number];

export interface OverridePropsMap {
  ProductCard: ProductCardProps;
  StoreFooter: StoreFooterProps;
}

export type OverrideMap = { [K in OverridableName]?: ComponentType<OverridePropsMap[K]> };
