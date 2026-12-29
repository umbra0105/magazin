import {
  cmsBlockTextsRo,
  cmsBlogTextsRo,
  cmsHomeTextsRo,
  cmsSectionTextsRo,
} from "@ecom/shared/cms-texts-ro";
import { z } from "zod";
import type { BlockStyle } from "./appearance";
import {
  choice,
  intBetween,
  linkValue,
  listEntry,
  listOf,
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

/** Variantele de prezentare ale secțiunilor. Numele sunt generice: o temă le desenează în felul ei. */
export const HERO_HEIGHTS = ["full", "medium", "low"] as const;
export const SECTION_TONES = ["plain", "tinted", "dark"] as const;
export const SECTION_EFFECTS = ["none", "water", "steam"] as const;
export const ILLUSTRATIONS = ["none", "pool"] as const;
export const PHOTO_LAYOUTS = ["offset", "wide", "grid"] as const;
export const WORK_LAYOUTS = ["carousel", "grid"] as const;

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
    // adăugate ulterior: lipsesc din blocurile deja salvate, care rămân neschimbate
    kicker: optionalText(80).optional(),
    secondButtonLabel: optionalText(60).optional(),
    secondButtonHref: linkValue.optional(),
    mobileImage: mediaValue.optional(),
    height: choice(HERO_HEIGHTS).optional(),
  })
  .superRefine(pairedLink("buttonLabel", "buttonHref"))
  .superRefine(pairedLink("secondButtonLabel", "secondButtonHref"));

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
    image: mediaValue.optional(),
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

const benefit = listEntry({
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

const kicker = optionalText(80);

/** Două butoane opționale, fiecare cu text și adresă. */
const twoButtons = {
  buttonLabel: optionalText(60),
  buttonHref: linkValue,
  secondButtonLabel: optionalText(60),
  secondButtonHref: linkValue,
};

const titled = (max = 2_000) => ({
  title: requiredText(160, TITLE_REQUIRED),
  text: optionalText(max),
});

const linkItem = listEntry({
  label: requiredText(80, "Textul legăturii este obligatoriu."),
  href: linkValue.refine((value) => value !== "", { error: "Scrie adresa legăturii." }),
});

/** Prezentare: un paragraf mare și câteva repere scurte. */
const intro = z.strictObject({
  kicker,
  text: requiredText(1_200, "Textul este obligatoriu."),
  items: listOf(
    listEntry({ title: requiredText(60, TITLE_REQUIRED), text: optionalText(200) }),
    0,
    6,
  ),
});

/** Carduri cu fotografie și legătură. */
const cards = z.strictObject({
  kicker,
  ...titled(400),
  items: listOf(
    listEntry({
      title: requiredText(80, TITLE_REQUIRED),
      text: optionalText(300),
      image: mediaValue,
      // cu o fotografie «înainte», cardul arată cele două suprapuse, cu cursor
      beforeImage: mediaValue.optional(),
      href: linkValue,
      linkLabel: optionalText(60),
    }),
    1,
    8,
  ),
});

const beforeAfter = z.strictObject({
  title: optionalText(160),
  text: optionalText(600),
  beforeImage: mediaValue,
  afterImage: mediaValue,
  beforeLabel: optionalText(30),
  afterLabel: optionalText(30),
});

/** Bandă cu fotografie alături de text. */
const featureBand = z
  .strictObject({
    kicker,
    ...titled(900),
    image: mediaValue,
    effect: choice(SECTION_EFFECTS),
    ...twoButtons,
    items: listOf(listEntry({ title: requiredText(80, TITLE_REQUIRED) }), 0, 6).optional(),
  })
  .superRefine(pairedLink("buttonLabel", "buttonHref"))
  .superRefine(pairedLink("secondButtonLabel", "secondButtonHref"));

/** Îndemn pe fotografie, cu legături înrudite. */
const callToAction = z
  .strictObject({
    ...titled(600),
    image: mediaValue,
    effect: choice(SECTION_EFFECTS),
    ...twoButtons,
    linksTitle: optionalText(80),
    items: listOf(linkItem, 0, 8),
  })
  .superRefine(pairedLink("buttonLabel", "buttonHref"))
  .superRefine(pairedLink("secondButtonLabel", "secondButtonHref"));

const titledItem = listEntry({
  title: requiredText(160, TITLE_REQUIRED),
  text: optionalText(600),
});

/** Pași numerotați. */
const steps = z.strictObject({
  kicker,
  ...titled(900),
  items: listOf(titledItem, 1, 12),
  illustration: choice(ILLUSTRATIONS),
  tone: choice(SECTION_TONES),
});

/** Listă de puncte: ce include, variante, ce influențează prețul. */
const pointList = z.strictObject({
  kicker,
  ...titled(900),
  items: listOf(titledItem, 1, 16),
  tone: choice(SECTION_TONES),
});

/** Titlu și text liber simplu (paragrafele se despart cu un rând gol). */
const titledText = z.strictObject({
  kicker,
  ...titled(4_000),
  tone: choice(SECTION_TONES),
});

const questions = z.strictObject({
  title: requiredText(160, TITLE_REQUIRED),
  items: listOf(
    listEntry({
      question: requiredText(300, "Întrebarea este obligatorie."),
      answer: requiredText(2_000, "Răspunsul este obligatoriu."),
    }),
    1,
    20,
  ),
});

const photoGroup = z.strictObject({
  layout: choice(PHOTO_LAYOUTS),
  items: listOf(listEntry({ image: mediaValue, caption: optionalText(160) }), 1, 6),
});

const portfolioWorks = z
  .strictObject({
    kicker,
    ...titled(400),
    workType: z.string({ error: "Valoare invalidă." }).max(80).nullable(),
    count: intBetween(2, 12),
    layout: choice(WORK_LAYOUTS),
    linkLabel: optionalText(60),
    linkHref: linkValue,
  })
  .superRefine(pairedLink("linkLabel", "linkHref"));

const contactForm = z.strictObject({
  kicker,
  ...titled(600),
  image: mediaValue,
  effect: choice(SECTION_EFFECTS),
});

/** Locul în care o pagină a magazinului (lucrări, contact) își pune conținutul propriu. */
const pageContent = z.strictObject({});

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
const area = (name: string, max: number): FieldSpec => ({ name, kind: "textarea", max });
const media = (name: string): FieldSpec => ({ name, kind: "media" });
const pick = (name: string, options: readonly string[]): FieldSpec => ({
  name,
  kind: "choice",
  options,
});
const itemList = (
  min: number,
  max: number,
  fields: readonly FieldSpec[],
  name = "items",
): FieldSpec => ({ name, kind: "items", min, max, fields });

const TWO_BUTTON_FIELDS = [
  ...button("buttonLabel", "buttonHref"),
  ...button("secondButtonLabel", "secondButtonHref"),
];
const NO_BUTTONS = {
  buttonLabel: "",
  buttonHref: "",
  secondButtonLabel: "",
  secondButtonHref: "",
};
const s = cmsSectionTextsRo;

export const BLOCK_DEFINITIONS = {
  hero: {
    schema: hero,
    fields: [
      text("title", 120, true),
      { name: "text", kind: "textarea", max: 300 },
      ...button("buttonLabel", "buttonHref"),
      { name: "image", kind: "media" },
      { name: "featuredProductWhenNoImage", kind: "boolean" },
      text("kicker", 80),
      ...button("secondButtonLabel", "secondButtonHref"),
      media("mobileImage"),
      pick("height", HERO_HEIGHTS),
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
      media("image"),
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
  intro: {
    schema: intro,
    fields: [
      text("kicker", 80),
      area("text", 1_200),
      itemList(0, 6, [text("title", 60, true), text("text", 200)]),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof intro> => ({ kicker: "", text: s.introText, items: [] }),
  },
  cards: {
    schema: cards,
    fields: [
      text("kicker", 80),
      text("title", 160, true),
      area("text", 400),
      itemList(1, 8, [
        text("title", 80, true),
        area("text", 300),
        media("image"),
        media("beforeImage"),
        { name: "href", kind: "link" },
        text("linkLabel", 60),
      ]),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof cards> => ({
      kicker: "",
      title: s.cardsTitle,
      text: "",
      items: [
        { title: s.cardTitle, text: "", image: null, beforeImage: null, href: "", linkLabel: "" },
      ],
    }),
  },
  beforeAfter: {
    schema: beforeAfter,
    fields: [
      text("title", 160),
      area("text", 600),
      media("beforeImage"),
      media("afterImage"),
      text("beforeLabel", 30),
      text("afterLabel", 30),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof beforeAfter> => ({
      title: s.beforeAfterTitle,
      text: "",
      beforeImage: null,
      afterImage: null,
      beforeLabel: s.before,
      afterLabel: s.after,
    }),
  },
  featureBand: {
    schema: featureBand,
    fields: [
      text("kicker", 80),
      text("title", 160, true),
      area("text", 900),
      media("image"),
      pick("effect", SECTION_EFFECTS),
      ...TWO_BUTTON_FIELDS,
      itemList(0, 6, [text("title", 80, true)]),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof featureBand> => ({
      kicker: "",
      title: s.bandTitle,
      text: "",
      image: null,
      effect: "none",
      ...NO_BUTTONS,
      items: [],
    }),
  },
  callToAction: {
    schema: callToAction,
    fields: [
      text("title", 160, true),
      area("text", 600),
      media("image"),
      pick("effect", SECTION_EFFECTS),
      ...TWO_BUTTON_FIELDS,
      text("linksTitle", 80),
      itemList(0, 8, [text("label", 80, true), { name: "href", kind: "link" }]),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof callToAction> => ({
      title: s.ctaTitle,
      text: "",
      image: null,
      effect: "none",
      ...NO_BUTTONS,
      linksTitle: "",
      items: [],
    }),
  },
  steps: {
    schema: steps,
    fields: [
      text("kicker", 80),
      text("title", 160, true),
      area("text", 900),
      itemList(1, 12, [text("title", 160, true), area("text", 600)]),
      pick("illustration", ILLUSTRATIONS),
      pick("tone", SECTION_TONES),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof steps> => ({
      kicker: "",
      title: s.stepsTitle,
      text: "",
      items: [{ title: s.stepTitle, text: "" }],
      illustration: "none",
      tone: "plain",
    }),
  },
  pointList: {
    schema: pointList,
    fields: [
      text("kicker", 80),
      text("title", 160, true),
      area("text", 900),
      itemList(1, 16, [text("title", 160, true), area("text", 600)]),
      pick("tone", SECTION_TONES),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof pointList> => ({
      kicker: "",
      title: s.pointsTitle,
      text: "",
      items: [{ title: s.pointTitle, text: "" }],
      tone: "plain",
    }),
  },
  titledText: {
    schema: titledText,
    fields: [
      text("kicker", 80),
      text("title", 160, true),
      area("text", 4_000),
      pick("tone", SECTION_TONES),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof titledText> => ({
      kicker: "",
      title: s.textTitle,
      text: "",
      tone: "plain",
    }),
  },
  questions: {
    schema: questions,
    fields: [
      text("title", 160, true),
      itemList(1, 20, [text("question", 300, true), area("answer", 2_000)]),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof questions> => ({
      title: s.questionsTitle,
      items: [{ question: s.question, answer: s.answer }],
    }),
  },
  photoGroup: {
    schema: photoGroup,
    fields: [
      pick("layout", PHOTO_LAYOUTS),
      itemList(1, 6, [media("image"), text("caption", 160)]),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof photoGroup> => ({
      layout: "offset",
      items: [{ image: null, caption: "" }],
    }),
  },
  portfolioWorks: {
    schema: portfolioWorks,
    fields: [
      text("kicker", 80),
      text("title", 160, true),
      area("text", 400),
      { name: "workType", kind: "workType" },
      { name: "count", kind: "integer", min: 2, max: 12 },
      pick("layout", WORK_LAYOUTS),
      ...button("linkLabel", "linkHref"),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof portfolioWorks> => ({
      kicker: "",
      title: s.worksTitle,
      text: "",
      workType: null,
      count: 6,
      layout: "carousel",
      linkLabel: s.worksLink,
      linkHref: "/lucrari",
    }),
  },
  contactForm: {
    schema: contactForm,
    fields: [
      text("kicker", 80),
      text("title", 160, true),
      area("text", 600),
      media("image"),
      pick("effect", SECTION_EFFECTS),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof contactForm> => ({
      kicker: "",
      title: s.contactTitle,
      text: "",
      image: null,
      effect: "none",
    }),
  },
  pageContent: {
    schema: pageContent,
    fields: [] satisfies FieldSpec[],
    defaults: (): z.input<typeof pageContent> => ({}),
  },
} as const;

export type BlockType = keyof typeof BLOCK_DEFINITIONS;

export type BlockData<T extends BlockType> = z.output<(typeof BLOCK_DEFINITIONS)[T]["schema"]>;

export type Block = {
  /** `hidden`: blocul rămâne în ciornă, dar nu se arată (nici în pagina publicată, nici în previzualizare). */
  [T in BlockType]: {
    id: string;
    type: T;
    data: BlockData<T>;
    hidden?: true;
    /** variantele de aspect alese (vezi `appearance.ts`); lipsă = cum arăta dintotdeauna */
    style?: BlockStyle;
  };
}[BlockType];

export const BLOCK_TYPES = Object.keys(BLOCK_DEFINITIONS) as BlockType[];

export function isBlockType(value: unknown): value is BlockType {
  return typeof value === "string" && Object.hasOwn(BLOCK_DEFINITIONS, value);
}
