import { cmsShowcaseTextsRo } from "@ecom/shared/cms-texts-ro";
import { z } from "zod";
import {
  choice,
  linkValue,
  mediaValue,
  optionalText,
  pairedLink,
  requiredText,
  type FieldSpec,
} from "./fields";

/**
 * Secțiunile de prezentare (kit-1): prima secțiune cu fotografii care se schimbă, cercul de servicii, comparația
 * înainte/după, galeria, banda închisă, etapele de lucru și formularul de ofertă. Sunt blocuri obișnuite, pentru orice
 * magazin; un kit de aspect doar le completează cu textele lui. Toate textele ajung în HTML-ul trimis de server, iar o
 * secțiune fără fotografii rămâne îngrijită (sau lipsește).
 */

export const SERVICE_ICONS = [
  "design",
  "build",
  "finish",
  "equipment",
  "light",
  "deck",
  "accessory",
  "maintenance",
  "cabin",
  "other",
] as const;
export type ServiceIcon = (typeof SERVICE_ICONS)[number];

export const STEP_DRAWINGS = ["visit", "offer", "build", "handover"] as const;
export type StepDrawing = (typeof STEP_DRAWINGS)[number];

/** Numele secțiunii în adresă («/#servicii»). Îl pune kitul; din formular nu se schimbă. */
const anchor = z
  .string()
  .regex(/^[a-z][a-z0-9-]{0,39}$/, { error: "Valoare invalidă." })
  .optional();

const TITLE_REQUIRED = "Titlul este obligatoriu.";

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

const slideshowHero = z
  .strictObject({
    title: requiredText(120, TITLE_REQUIRED),
    text: optionalText(300),
    buttonLabel: optionalText(60),
    buttonHref: linkValue,
    secondLabel: optionalText(60),
    secondHref: linkValue,
    slides: z
      .array(z.strictObject({ image: mediaValue }), { error: "Valoare invalidă." })
      .max(6, { error: "Cel mult 6 fotografii." }),
    anchor,
  })
  .superRefine(pairedLink("buttonLabel", "buttonHref"))
  .superRefine(pairedLink("secondLabel", "secondHref"));

const service = z.strictObject({
  icon: choice(SERVICE_ICONS),
  /** Pictograma proprie, în locul celei din listă. */
  iconImage: mediaValue.default(null),
  title: requiredText(60, "Scrie numele serviciului."),
  text: optionalText(300),
  image: mediaValue,
  href: linkValue,
});

const serviceRing = z.strictObject({
  title: requiredText(80, TITLE_REQUIRED),
  text: optionalText(200),
  linkLabel: optionalText(40),
  services: z
    .array(service, { error: "Adaugă între 3 și 8 servicii." })
    .min(3, { error: "Adaugă cel puțin 3 servicii." })
    .max(8, { error: "Cel mult 8 servicii." }),
  anchor,
});

const beforeAfter = z
  .strictObject({
    title: requiredText(80, TITLE_REQUIRED),
    text: optionalText(600),
    beforeImage: mediaValue,
    afterImage: mediaValue,
    beforeLabel: requiredText(20, "Numele primei fotografii este obligatoriu."),
    afterLabel: requiredText(20, "Numele celei de-a doua fotografii este obligatoriu."),
    buttonLabel: optionalText(60),
    buttonHref: linkValue,
    moreLabel: optionalText(60),
    moreHref: linkValue,
    anchor,
  })
  .superRefine(pairedLink("buttonLabel", "buttonHref"))
  .superRefine(pairedLink("moreLabel", "moreHref"));

const galleryItem = z.strictObject({
  image: mediaValue,
  caption: optionalText(80),
  text: optionalText(120),
});

const gallery = z.strictObject({
  title: requiredText(80, TITLE_REQUIRED),
  items: z
    .array(galleryItem, { error: "Valoare invalidă." })
    .max(12, { error: "Cel mult 12 fotografii." }),
  anchor,
});

const featureBand = z
  .strictObject({
    title: requiredText(80, TITLE_REQUIRED),
    text: optionalText(400),
    image: mediaValue,
    buttonLabel: optionalText(60),
    buttonHref: linkValue,
    moreLabel: optionalText(60),
    moreHref: linkValue,
    anchor,
  })
  .superRefine(pairedLink("buttonLabel", "buttonHref"))
  .superRefine(pairedLink("moreLabel", "moreHref"));

const step = z.strictObject({
  drawing: choice(STEP_DRAWINGS),
  /** Desenul propriu, în locul celui din listă. */
  drawingImage: mediaValue.default(null),
  title: requiredText(40, "Scrie numele etapei."),
  text: optionalText(160),
});

const processSteps = z.strictObject({
  title: requiredText(80, TITLE_REQUIRED),
  steps: z
    .array(step, { error: "Adaugă între 2 și 6 etape." })
    .min(2, { error: "Adaugă cel puțin 2 etape." })
    .max(6, { error: "Cel mult 6 etape." }),
  anchor,
});

const quoteForm = z.strictObject({
  title: requiredText(80, TITLE_REQUIRED),
  text: optionalText(300),
  buttonLabel: requiredText(40, "Textul butonului este obligatoriu."),
  thanks: requiredText(200, "Scrie mesajul de după trimitere."),
  anchor,
});

const texts = cmsShowcaseTextsRo;

export const SHOWCASE_DEFINITIONS = {
  slideshowHero: {
    schema: slideshowHero,
    fields: [
      text("title", 120, true),
      { name: "text", kind: "textarea", max: 300 },
      ...button("buttonLabel", "buttonHref"),
      ...button("secondLabel", "secondHref"),
      {
        name: "slides",
        kind: "items",
        min: 0,
        max: 6,
        fields: [{ name: "image", kind: "media" }],
      },
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof slideshowHero> => ({
      title: texts.hero.title,
      text: texts.hero.text,
      buttonLabel: texts.hero.button,
      buttonHref: "/contact",
      secondLabel: texts.hero.second,
      secondHref: "/magazin",
      slides: [],
    }),
  },
  serviceRing: {
    schema: serviceRing,
    fields: [
      text("title", 80, true),
      text("text", 200),
      text("linkLabel", 40),
      {
        name: "services",
        kind: "items",
        min: 3,
        max: 8,
        fields: [
          { name: "icon", kind: "choice", options: SERVICE_ICONS },
          { name: "iconImage", kind: "media" },
          text("title", 60, true),
          { name: "text", kind: "textarea", max: 300 },
          { name: "image", kind: "media" },
          { name: "href", kind: "link" },
        ],
      },
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof serviceRing> => ({
      title: texts.services.title,
      text: "",
      linkLabel: texts.services.link,
      services: texts.services.items.map((item) => ({
        icon: item.icon,
        iconImage: null,
        title: item.title,
        text: item.text,
        image: null,
        href: "",
      })),
    }),
  },
  beforeAfter: {
    schema: beforeAfter,
    fields: [
      text("title", 80, true),
      { name: "text", kind: "textarea", max: 600 },
      { name: "beforeImage", kind: "media" },
      { name: "afterImage", kind: "media" },
      text("beforeLabel", 20, true),
      text("afterLabel", 20, true),
      ...button("buttonLabel", "buttonHref"),
      ...button("moreLabel", "moreHref"),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof beforeAfter> => ({
      title: texts.compare.title,
      text: "",
      beforeImage: null,
      afterImage: null,
      beforeLabel: texts.compare.before,
      afterLabel: texts.compare.after,
      buttonLabel: "",
      buttonHref: "",
      moreLabel: "",
      moreHref: "",
    }),
  },
  gallery: {
    schema: gallery,
    fields: [
      text("title", 80, true),
      {
        name: "items",
        kind: "items",
        min: 0,
        max: 12,
        fields: [{ name: "image", kind: "media" }, text("caption", 80), text("text", 120)],
      },
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof gallery> => ({ title: texts.gallery.title, items: [] }),
  },
  featureBand: {
    schema: featureBand,
    fields: [
      text("title", 80, true),
      { name: "text", kind: "textarea", max: 400 },
      { name: "image", kind: "media" },
      ...button("buttonLabel", "buttonHref"),
      ...button("moreLabel", "moreHref"),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof featureBand> => ({
      title: texts.band.title,
      text: "",
      image: null,
      buttonLabel: "",
      buttonHref: "",
      moreLabel: "",
      moreHref: "",
    }),
  },
  processSteps: {
    schema: processSteps,
    fields: [
      text("title", 80, true),
      {
        name: "steps",
        kind: "items",
        min: 2,
        max: 6,
        fields: [
          { name: "drawing", kind: "choice", options: STEP_DRAWINGS },
          { name: "drawingImage", kind: "media" },
          text("title", 40, true),
          text("text", 160),
        ],
      },
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof processSteps> => ({
      title: texts.steps.title,
      steps: texts.steps.items.map((item) => ({ ...item, drawingImage: null })),
    }),
  },
  quoteForm: {
    schema: quoteForm,
    fields: [
      text("title", 80, true),
      text("text", 300),
      text("buttonLabel", 40, true),
      text("thanks", 200, true),
    ] satisfies FieldSpec[],
    defaults: (): z.input<typeof quoteForm> => ({
      title: texts.quote.title,
      text: "",
      buttonLabel: texts.quote.button,
      thanks: texts.quote.thanks,
    }),
  },
} as const;
