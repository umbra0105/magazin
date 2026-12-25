import type { PresetKey } from "../branding/tokens";
import type { BlockType } from "../cms/blocks/definitions";
import type { KitId, KitTextsId } from "./ids";

/**
 * Aspectul și conținutul sunt două alegeri separate. Kitul spune cum arată magazinul (presetul de temă și ordinea
 * secțiunilor paginii de start); setul de texte spune ce scrie în ele. Amândouă sunt doar date: un kit sau un set nou e o
 * intrare în registru, nu cod rescris.
 */
export interface Kit {
  id: KitId;
  name: string;
  description: string;
  preset: PresetKey;
  /** Secțiunile paginii de start, în ordine. Fiecare set de texte le completează pe toate. */
  sections: readonly BlockType[];
}

/** Datele unei secțiuni, validate de schema blocului la aplicare. */
export type KitData = Readonly<Record<string, unknown>>;

export interface KitPage {
  slug: string;
  title: string;
  description: string;
  paragraphs: readonly string[];
}

export interface KitTexts {
  id: KitTextsId;
  name: string;
  description: string;
  home: {
    seoTitle: string;
    seoDescription: string;
    sections: Partial<Record<BlockType, KitData>>;
  };
  /** Pagini de serviciu, create ca ciorne; legăturile spre ele apar doar după publicare. */
  pages: readonly KitPage[];
  /** Titlul paginii «Magazin»; gol = cel obișnuit. */
  shopTitle: string;
  menu: readonly { label: string; url: string }[];
}
