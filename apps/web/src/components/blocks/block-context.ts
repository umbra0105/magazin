import type { BlockData, BlockType, CardLayout, PageImage } from "@ecom/core";
import type { ReactNode } from "react";
import type { StorefrontFormat } from "@/lib/storefront-catalog";
import type { StorefrontChrome } from "@/lib/storefront-chrome";

/** Ce primește fiecare bloc pe lângă datele lui. Doar date publice (niciun cost, niciun preț calculat aici). */
export interface BlockContext {
  chrome: Pick<StorefrontChrome, "storeName" | "tagline" | "menu">;
  cardLayout: CardLayout;
  format: StorefrontFormat;
  images: Record<string, PageImage>;
}

export interface BlockProps<T extends BlockType> {
  data: BlockData<T>;
  context: BlockContext;
  /** Blocul poartă titlul paginii (`h1`): cel mult unul pe pagină. */
  isPageHeading: boolean;
  /** Primul bloc din pagină: imaginea lui mare e LCP. */
  first: boolean;
}

export type BlockComponent<T extends BlockType> = (
  props: BlockProps<T>,
) => ReactNode | Promise<ReactNode>;
