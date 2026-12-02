import { randomUUID } from "node:crypto";
import { cmsTemplateTextsRo } from "@ecom/shared/cms-texts-ro";
import { applyTextTokens } from "../blocks/content";
import {
  BLOCK_DEFINITIONS,
  type Block,
  type BlockData,
  type BlockType,
} from "../blocks/definitions";
import { defaultHomeBlocks } from "../defaults";

/**
 * REGISTRUL ȘABLOANELOR DE PAGINĂ (Faza 16b): singurul loc în care se adaugă un șablon. Un șablon e o listă ordonată de
 * blocuri valide, fără imagini; aplicarea lui face o COPIE în ciorna paginii, cu identificatori noi. Numele magazinului și
 * sloganul nu se scriu aici: blocurile au semnele `{magazin}` și `{slogan}`, înlocuite la aplicare cu valorile din setări.
 */

export type TemplateBlock = {
  [T in BlockType]: { type: T; data: BlockData<T> };
}[BlockType];

export interface PageTemplate {
  /** Stabil: ajunge în jurnalul de audit și în cereri. */
  id: string;
  name: string;
  description: string;
  blocks: readonly TemplateBlock[];
}

export interface StoreIdentity {
  storeName: string;
  tagline: string;
}

/** Un bloc al șablonului: valorile de pornire ale tipului, peste care se scriu cele proprii șablonului. */
function block<T extends BlockType>(type: T, data: Partial<BlockData<T>> = {}): TemplateBlock {
  const defaults = BLOCK_DEFINITIONS[type].defaults() as object;
  return {
    type,
    data: BLOCK_DEFINITIONS[type].schema.parse({ ...defaults, ...data }),
  } as TemplateBlock;
}

const { classic, imageLed, catalog } = cmsTemplateTextsRo;

export const PAGE_TEMPLATES: readonly PageTemplate[] = [
  {
    id: "classic",
    name: classic.name,
    description: classic.description,
    // aceeași compoziție ca pagina de start a seed-ului, ca cele două să nu se despartă
    blocks: defaultHomeBlocks().map(({ type, data }) => ({ type, data }) as TemplateBlock),
  },
  {
    id: "image-led",
    name: imageLed.name,
    description: imageLed.description,
    blocks: [
      block("hero"),
      block("campaignBanner", {
        title: imageLed.banner.title,
        text: imageLed.banner.text,
        buttonLabel: imageLed.banner.button,
        buttonHref: "/magazin",
      }),
      block("textWithImage", { title: imageLed.about.title, text: imageLed.about.text }),
      block("products"),
      block("brands"),
    ],
  },
  {
    id: "catalog",
    name: catalog.name,
    description: catalog.description,
    blocks: [
      block("products"),
      block("products", { source: "new", title: catalog.newest.title, text: catalog.newest.text }),
      block("featuredCategories"),
      block("benefitsBar"),
      block("brands"),
    ],
  },
];

export const findTemplate = (id: string): PageTemplate | null =>
  PAGE_TEMPLATES.find((template) => template.id === id) ?? null;

/** Identificator de bloc nou (aceeași formă ca la blocurile din editor). */
export const newBlockId = (): string => `b${randomUUID().replaceAll("-", "").slice(0, 20)}`;

function withIdentity(value: unknown, identity: StoreIdentity): unknown {
  if (typeof value === "string") {
    return value.includes("{") ? applyTextTokens(value, identity) : value;
  }
  if (Array.isArray(value)) return value.map((item) => withIdentity(item, identity));
  if (typeof value === "object" && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, withIdentity(item, identity)]),
    );
  }
  return value;
}

/** Blocurile unui șablon, gata de pus într-o ciornă: copie, identificatori noi, valorile din setări. */
export function instantiateTemplate(id: string, identity: StoreIdentity): Block[] | null {
  const template = findTemplate(id);
  if (!template) return null;
  return template.blocks.map(
    (item) =>
      ({ id: newBlockId(), type: item.type, data: withIdentity(item.data, identity) }) as Block,
  );
}
