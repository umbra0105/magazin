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
  /** Paginile publicate: o secțiune de prezentare nu trimite spre o pagină nepublicată. */
  /** Cu un kit de aspect activ (schimbă așezarea unor blocuri). */
  kit?: boolean;
  publishedSlugs?: ReadonlySet<string>;
  /** Secțiunile paginii de start spre care se poate trimite; lipsă = nu se cunosc. */
  sections?: ReadonlySet<string>;
  /** Textul de informare al formularului de ofertă; fără el, formularul nu se arată. */
  offer?: { consentText: string; privacyHref: string | null };
}

export interface BlockProps<T extends BlockType> {
  data: BlockData<T>;
  context: BlockContext;
  /** Blocul poartă titlul paginii (`h1`): cel mult unul pe pagină. */
  isPageHeading: boolean;
  /** Primul bloc din pagină: imaginea lui mare e LCP. */
  first: boolean;
  /** Numele secțiunii în adresă («/#servicii»), când are unul. */
  anchor?: string | undefined;
}

export type BlockComponent<T extends BlockType> = (
  props: BlockProps<T>,
) => ReactNode | Promise<ReactNode>;
