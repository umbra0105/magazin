import { cmsBlockTextsRo, cmsBlogTextsRo, cmsHomeTextsRo } from "@ecom/shared/cms-texts-ro";
import { z } from "zod";
import {
  choice,
  intBetween,
  linkValue,
  mediaValue,
  optionalText,
  pairedLink,
  recordIds,
  requiredText,
  type FieldSpec,
} from "./fields";

/**
 * REGISTRUL BLOCURILOR: singurul loc în care se adaugă un bloc. O intrare nouă aici (schemă, valori implicite, câmpurile
 * formularului) obligă prin tipuri componenta de randare și textele din `messages`; formularul din admin se desenează singur
 * din `fields`, iar imaginile folosite se găsesc din câmpurile de tip `media` (nicio altă listă de ținut la zi).
 */

export const BENEFIT_ICONS = [
  "truck",
  "shield",
  "wallet",
  "headset",
  "package",
  "clock",
  "wrench",
  "phone",
  "mail",
  "leaf",
  "award",
  "refresh",
] as const;
export type BenefitIcon = (typeof BENEFIT_ICONS)[number];

export const PRODUCT_SOURCES = ["recommended", "new", "collection", "manual"] as const;

const MAX_CHOSEN_PRODUCTS = 12;
export type ProductSource = (typeof PRODUCT_SOURCES)[number];

const SELECTION_MODES = ["auto", "manual"] as const;
const IMAGE_POSITIONS = ["left", "right"] as const;

/** Numele paginii «Toate produsele» a vitrinei. */
const SHOP = "/magazin";

const TITLE_REQUIRED = "Titlul este obligatoriu.";

const hero = z
  .strictObject({
    title: requiredText(120, TITLE_REQUIRED),
    text: optionalText(300),
    buttonLabel: optionalText(60),
    buttonHref: linkValue,
    image: mediaValue,
    featuredProductWhenNoImage: z.boolean({ error: "Valoare invalidă." }),
  })
  .superRefine(pairedLink("buttonLabel", "buttonHref"));

const featuredCategories = z
  .strictObject({
    title: requiredText(80, TITLE_REQUIRED),
    text: optionalText(200),
    mode: choice(SELECTION_MODES),
    count: intBetween(1, 12),
    categoryIds: recordIds(12),
  })
  .superRefine((value, context) => {
    if (value.mode === "manual" && value.categoryIds.length === 0) {
      context.addIssue({
        code: "custom",
        path: ["categoryIds"],
        message: "Alege cel puțin o categorie.",
      });
    }
  });

const products = z
  .strictObject({
    title: requiredText(80, TITLE_REQUIRED),
    text: optionalText(200),
    source: choice(PRODUCT_SOURCES),
    collectionId: z.string({ error: "Alege colecția." }).min(1).max(40).nullable(),
    count: intBetween(4, 12),
    linkLabel: optionalText(60),
    linkHref: linkValue,
    // lipsește din blocurile de dinainte de sursa «manual»: nu primește valoare implicită, ca ele să rămână neschimbate
    productIds: recordIds(MAX_CHOSEN_PRODUCTS).optional(),
  })
  .superRefine(pairedLink("linkLabel", "linkHref"))
  .superRefine((value, context) => {
    if (value.source === "collection" && value.collectionId === null) {
      context.addIssue({ code: "custom", path: ["collectionId"], message: "Alege colecția." });
    }
    const chosen = value.productIds ?? [];
    const problem = (message: string) =>
      context.addIssue({ code: "custom", path: ["productIds"], message });
    if (value.source === "manual" && chosen.length === 0) problem("Alege cel puțin un produs.");
    if (new Set(chosen).size !== chosen.length) problem("Un produs e ales de două ori.");
  });

const benefit = z.strictObject({
  icon: choice(BENEFIT_ICONS),
  title: requiredText(80, TITLE_REQUIRED),
  text: optionalText(160),
});

const benefitsBar = z.strictObject({
  label: requiredText(120, "Numele secțiunii este obligatoriu."),
  items: z
    .array(benefit, { error: "Adaugă între 2 și 6 beneficii." })
    .min(2, { error: "Adaugă cel puțin 2 beneficii." })
    .max(6, { error: "Cel mult 6 beneficii." }),
});

const brands = z
  .strictObject({
    title: requiredText(80, TITLE_REQUIRED),
    label: requiredText(120, "Numele secțiunii este obligatoriu."),
    mode: choice(SELECTION_MODES),
    count: intBetween(1, 24),
    brandIds: recordIds(24),
  })
  .superRefine((value, context) => {
    if (value.mode === "manual" && value.brandIds.length === 0) {
      context.addIssue({ code: "custom", path: ["brandIds"], message: "Alege cel puțin o marcă." });
    }
  });

const campaignBanner = z
  .strictObject({
    image: mediaValue,
    title: requiredText(80, TITLE_REQUIRED),
    text: optionalText(200),
    buttonLabel: optionalText(60),
    buttonHref: linkValue,
  })
  .superRefine(pairedLink("buttonLabel", "buttonHref"));

const textWithImage = z
  .strictObject({
    image: mediaValue,
    imagePosition: choice(IMAGE_POSITIONS),
    title: requiredText(80, TITLE_REQUIRED),
    text: optionalText(600),
    buttonLabel: optionalText(60),
    buttonHref: linkValue,
  })
  .superRefine(pairedLink("buttonLabel", "buttonHref"));

/** HTML-ul se sanitizează la scriere (`content.ts`) și din nou la afișare. Fără imagini: pentru ele există «Text cu imagine». */
const richText = z.strictObject({
  html: z
    .string({ error: "Valoare invalidă." })
    .max(100_000, { error: "Textul este prea lung (cel mult 100.000 de caractere)." }),
});

const blogPosts = z.strictObject({
  title: requiredText(80, TITLE_REQUIRED),
  text: optionalText(200),
  count: intBetween(3, 6),
});

const text = (name: string, max: number, required = false): FieldSpec => ({
  name,
  kind: "text",
  max,
  required,
});
const button = (label: string, href: string): FieldSpec[] => [
  text(label, 60),
  { name: href, kind: "link" },
];

export const BLOCK_DEFINITIONS = {
  hero: {
    schema: hero,
    fields: [
      text("title", 120, true),
      { name: "text", kind: "textarea", max: 300 },
      ...button("buttonLabel", "buttonHref"),
      { name: "image", kind: "media" },
      { name: "featuredProductWhenNoImage", kind: "boolean" },
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof hero> => ({
      title: cmsBlockTextsRo.heroTitle,
      text: cmsBlockTextsRo.heroText,
      buttonLabel: cmsHomeTextsRo.hero.button,
      buttonHref: SHOP,
      image: null,
      featuredProductWhenNoImage: true,
    }),
  },
  featuredCategories: {
    schema: featuredCategories,
    fields: [
      text("title", 80, true),
      text("text", 200),
      { name: "mode", kind: "choice", options: SELECTION_MODES },
      { name: "count", kind: "integer", min: 1, max: 12, when: { field: "mode", equals: "auto" } },
      {
        name: "categoryIds",
        kind: "categories",
        max: 12,
        when: { field: "mode", equals: "manual" },
      },
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof featuredCategories> => ({
      title: cmsBlockTextsRo.categoriesTitle,
      text: cmsHomeTextsRo.categories.lede,
      mode: "auto",
      count: 6,
      categoryIds: [],
    }),
  },
  products: {
    schema: products,
    fields: [
      text("title", 80, true),
      text("text", 200),
      { name: "source", kind: "choice", options: PRODUCT_SOURCES },
      { name: "collectionId", kind: "collection", when: { field: "source", equals: "collection" } },
      {
        name: "productIds",
        kind: "products",
        max: MAX_CHOSEN_PRODUCTS,
        when: { field: "source", equals: "manual" },
      },
      { name: "count", kind: "integer", min: 4, max: 12, when: { field: "source", not: "manual" } },
      ...button("linkLabel", "linkHref"),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof products> => ({
      title: cmsBlockTextsRo.productsTitle,
      text: cmsHomeTextsRo.featured.lede,
      source: "recommended",
      collectionId: null,
      count: 8,
      linkLabel: cmsBlockTextsRo.productsLink,
      linkHref: SHOP,
    }),
  },
  benefitsBar: {
    schema: benefitsBar,
    fields: [
      text("label", 120, true),
      {
        name: "items",
        kind: "items",
        min: 2,
        max: 6,
        fields: [
          { name: "icon", kind: "choice", options: BENEFIT_ICONS },
          text("title", 80, true),
          text("text", 160),
        ],
      },
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof benefitsBar> => ({
      label: cmsBlockTextsRo.benefitsLabel,
      items: cmsHomeTextsRo.trust.items.map((item) => ({ ...item })),
    }),
  },
  brands: {
    schema: brands,
    fields: [
      text("title", 80, true),
      text("label", 120, true),
      { name: "mode", kind: "choice", options: SELECTION_MODES },
      { name: "count", kind: "integer", min: 1, max: 24, when: { field: "mode", equals: "auto" } },
      { name: "brandIds", kind: "brands", max: 24, when: { field: "mode", equals: "manual" } },
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof brands> => ({
      title: cmsBlockTextsRo.brandsTitle,
      label: cmsBlockTextsRo.brandsLabel,
      mode: "auto",
      count: 12,
      brandIds: [],
    }),
  },
  campaignBanner: {
    schema: campaignBanner,
    fields: [
      { name: "image", kind: "media" },
      text("title", 80, true),
      text("text", 200),
      ...button("buttonLabel", "buttonHref"),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof campaignBanner> => ({
      image: null,
      title: cmsBlockTextsRo.bannerTitle,
      text: "",
      buttonLabel: "",
      buttonHref: "",
    }),
  },
  textWithImage: {
    schema: textWithImage,
    fields: [
      { name: "image", kind: "media" },
      { name: "imagePosition", kind: "choice", options: IMAGE_POSITIONS },
      text("title", 80, true),
      { name: "text", kind: "textarea", max: 600 },
      ...button("buttonLabel", "buttonHref"),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof textWithImage> => ({
      image: null,
      imagePosition: "left",
      title: cmsBlockTextsRo.textWithImageTitle,
      text: "",
      buttonLabel: "",
      buttonHref: "",
    }),
  },
  richText: {
    schema: richText,
    fields: [{ name: "html", kind: "richText" }] satisfies FieldSpec[],
    defaults: (): z.input<typeof richText> => ({ html: "" }),
  },
  blogPosts: {
    schema: blogPosts,
    fields: [
      text("title", 80, true),
      text("text", 200),
      { name: "count", kind: "integer", min: 3, max: 6 },
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof blogPosts> => ({
      title: cmsBlogTextsRo.blockTitle,
      text: "",
      count: 3,
    }),
  },
} as const;

export type BlockType = keyof typeof BLOCK_DEFINITIONS;

export type BlockData<T extends BlockType> = z.output<(typeof BLOCK_DEFINITIONS)[T]["schema"]>;

/**
 * Un bloc dintr-o extensie de interfață (Faza 19): tipul din bază e `ext-<cheie>`, iar datele s-au validat cu schema construită din
 * câmpurile declarate de extensie (`extension-blocks.ts`).
 */
export interface ExtensionBlock {
  id: string;
  type: `ext-${string}`;
  data: Record<string, unknown>;
}

export type Block =
  | {
      [T in BlockType]: { id: string; type: T; data: BlockData<T> };
    }[BlockType]
  | ExtensionBlock;

export const BLOCK_TYPES = Object.keys(BLOCK_DEFINITIONS) as BlockType[];

export function isBlockType(value: unknown): value is BlockType {
  return typeof value === "string" && Object.hasOwn(BLOCK_DEFINITIONS, value);
}
