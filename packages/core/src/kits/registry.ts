import { newBlockId } from "../cms/templates/registry";
import { KIT_IDS, KIT_TEXT_IDS, type KitId, type KitTextsId } from "./ids";
import { SERVICES_SHOP_KIT } from "./services-shop";
import { NEUTRAL_TEXTS } from "./texts/neutral";
import { POOL_SAUNA_TEXTS } from "./texts/pool-sauna";
import type { Kit, KitPage, KitTexts } from "./types";

/** Toate kiturile și seturile de texte. Unul nou se adaugă aici și în `ids.ts`. */
const KIT_BY_ID: Readonly<Record<KitId, Kit>> = { "services-shop": SERVICES_SHOP_KIT };
const TEXTS_BY_ID: Readonly<Record<KitTextsId, KitTexts>> = {
  neutral: NEUTRAL_TEXTS,
  "pool-sauna": POOL_SAUNA_TEXTS,
};

export const KITS: readonly Kit[] = KIT_IDS.map((id) => KIT_BY_ID[id]);
export const KIT_TEXTS: readonly KitTexts[] = KIT_TEXT_IDS.map((id) => TEXTS_BY_ID[id]);

export const findKit = (id: string): Kit | null =>
  KIT_IDS.includes(id as KitId) ? KIT_BY_ID[id as KitId] : null;

export const findKitTexts = (id: string): KitTexts | null =>
  KIT_TEXT_IDS.includes(id as KitTextsId) ? TEXTS_BY_ID[id as KitTextsId] : null;

/** Blocurile paginii de start: ordinea kitului, datele setului de texte, identificatori noi. */
export const homeBlocksOf = (kit: Kit, texts: KitTexts) =>
  kit.sections.map((type) => ({
    id: newBlockId(),
    type,
    data: structuredClone(texts.home.sections[type] ?? {}),
  }));

/** O pagină de serviciu: text de pornire scurt și formularul de ofertă. */
export const pageBlocksOf = (page: KitPage) => [
  {
    id: newBlockId(),
    type: "richText",
    data: { html: page.paragraphs.map((paragraph) => `<p>${paragraph}</p>`).join("") },
  },
  {
    id: newBlockId(),
    type: "quoteForm",
    data: {
      title: "Cere o ofertă",
      text: "",
      buttonLabel: "Trimite cererea",
      thanks: "Am primit cererea. Te contactăm în curând.",
    },
  },
];
