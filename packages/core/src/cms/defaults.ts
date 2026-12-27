import { cmsMenuLabelsRo } from "@ecom/shared/cms-texts-ro";
import { normalizeBlocks } from "./blocks/content";
import { BLOCK_DEFINITIONS, type Block, type BlockType } from "./blocks/definitions";
import type { MenuKey } from "./constants";

/**
 * Compoziția implicită: pagina de start de dinaintea CMS-ului și meniurile din subsol. O folosesc seed-ul (care o salvează ca
 * date editabile) și vitrina, ca rezervă pe o instalare unde seed-ul nu a rulat.
 */

const HOME_BLOCKS: readonly BlockType[] = [
  "hero",
  "benefitsBar",
  "featuredCategories",
  "products",
  "brands",
];

/** Blocurile paginii de start, în ordinea de azi. Id-uri fixe: compoziția de rezervă e aceeași la fiecare afișare. */
export function defaultHomeBlocks(): Block[] {
  return normalizeBlocks(
    HOME_BLOCKS.map((type, index) => ({
      id: `acasa${index + 1}`,
      type,
      data: BLOCK_DEFINITIONS[type].defaults(),
    })),
  );
}

export interface DefaultMenuItem {
  label: string;
  url: string;
}

/**
 * Meniurile cu care pornește un magazin: DOAR legături spre pagini care există în aplicație. Restul (livrare, garanții,
 * contact …) se creează ca pagini din admin și se adaugă în meniu de acolo.
 */
export const DEFAULT_MENU_ITEMS: Readonly<Record<MenuKey, readonly DefaultMenuItem[]>> = {
  "footer-info": [],
  "footer-legal": [
    { label: cmsMenuLabelsRo.terms, url: "/termeni-si-conditii" },
    { label: cmsMenuLabelsRo.privacy, url: "/politica-de-confidentialitate" },
  ],
  "header-extra": [],
  "footer-services": [],
};
