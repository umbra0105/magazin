import type {
  BlockData,
  BlockStyle,
  BlockType,
  CardLayout,
  PageImage,
  PermissionSubject,
  StorefrontTheme,
} from "@ecom/core";
import type { ReactNode } from "react";
import type { StorefrontFormat } from "@/lib/storefront-catalog";
import type { StorefrontChrome } from "@/lib/storefront-chrome";

/** Ce primește fiecare bloc pe lângă datele lui. Doar date publice (niciun cost, niciun preț calculat aici). */
export interface BlockContext {
  chrome: Pick<StorefrontChrome, "storeName" | "tagline" | "menu">;
  cardLayout: CardLayout;
  format: StorefrontFormat;
  images: Record<string, PageImage>;
  /** Tema de aspect; lipsă = cea implicită. */
  theme?: StorefrontTheme;
  /** Previzualizarea ciornei: lucrările-ciornă apar, marcate. */
  preview?: { subject: PermissionSubject };
  /** Numele paginii cu adresă proprie, pentru firul de navigare al temelor care îl arată peste fotografie. */
  trail?: string;
  /** Conținutul propriu al unei pagini a magazinului (lista de lucrări, formularul), pus de blocul «Conținutul paginii». */
  content?: ReactNode;
  /** Mesajul cu care se deschide formularul de contact (venind de la o lucrare). */
  initialMessage?: string;
  /** Editorul de pe pagină: se pun marcajele de editare (vezi `edit-mark.tsx`). Lipsă în orice pagină publică. */
  edit?: {
    /** elementele listelor → numărul lor din ciornă */
    itemIndex: ReadonlyMap<unknown, number>;
    /** ce se scrie în locul unei secțiuni care acum nu are ce arăta */
    emptyText: string;
  };
  /** Aspectul ales al secțiunii care se desenează acum. */
  look?: BlockStyle;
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

export type BlockRenderers = { readonly [T in BlockType]: BlockComponent<T> };
