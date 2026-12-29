import { z } from "zod";
import { MENU_KEYS, PAGE_PLACEMENTS, MAX_BLOCKS_PER_PAGE, MENU_MAX_ITEMS } from "../constants";

/**
 * Formatul unui «pachet de conținut»: o arhivă ZIP cu `manifest.json` și fotografiile din `media/`. Aduce pagini și lucrări
 * (ciorne), tipuri de lucrare, elemente de meniu, logo-uri și textele antetului și subsolului temelor. NU aduce produse,
 * prețuri, date de firmă, telefon sau email: schema strictă nu are unde să le pună.
 */
export const PACKAGE_FORMAT = "content-package";
export const PACKAGE_VERSION = 1;
export const MANIFEST_NAME = "manifest.json";
/** Fișierul primit de la administrator. */
export const MAX_PACKAGE_BYTES = 60 * 1024 * 1024;
export const MAX_PACKAGE_ENTRIES = 300;
export const MAX_ENTRY_BYTES = 15 * 1024 * 1024;
export const MAX_UNPACKED_BYTES = 150 * 1024 * 1024;
export const MAX_MANIFEST_BYTES = 2 * 1024 * 1024;
export const MEDIA_ENTRY_PATTERN = /^media\/[a-z0-9][a-z0-9._-]{0,120}$/;

const key = z.string().regex(/^[a-z0-9][a-z0-9-]{0,79}$/);
const short = (max: number) => z.string().max(max);
const picture = z.strictObject({ media: key, alt: short(300) });

const block = z.strictObject({
  type: short(40),
  data: z.record(z.string(), z.unknown()),
  hidden: z.boolean().optional(),
  /** variante de aspect; le validează pagina, ca la orice salvare */
  style: z.record(z.string(), short(20)).optional(),
});

const page = z.strictObject({
  key,
  title: short(200),
  /** La pagina de start nu se folosește. */
  slug: short(80).default(""),
  home: z.boolean().default(false),
  placement: z.enum(PAGE_PLACEMENTS).nullable().default(null),
  seoTitle: short(200).default(""),
  seoDescription: short(500).default(""),
  noindex: z.boolean().default(false),
  blocks: z.array(block).max(MAX_BLOCKS_PER_PAGE),
});

const work = z.strictObject({
  title: short(200),
  slug: short(100),
  type: key.nullable().default(null),
  locality: short(120).default(""),
  cover: picture.nullable().default(null),
  gallery: z.array(picture).max(40).default([]),
  clientRequest: short(20_000).default(""),
  steps: z
    .array(z.strictObject({ title: short(160), text: short(2_000) }))
    .max(20)
    .default([]),
  equipment: z.array(short(160)).max(40).default([]),
  duration: short(120).default(""),
  suitedFor: short(20_000).default(""),
  costFactors: short(20_000).default(""),
  maintenance: short(20_000).default(""),
  faq: z
    .array(z.strictObject({ question: short(300), answer: short(2_000) }))
    .max(20)
    .default([]),
  before: picture.nullable().default(null),
  after: picture.nullable().default(null),
  servicePage: key.nullable().default(null),
  ctaText: short(300).default(""),
  seoTitle: short(200).default(""),
  seoDescription: short(500).default(""),
});

const menuItem = z.union([
  z.strictObject({ label: short(80), page: key }),
  z.strictObject({ label: short(80), url: short(500) }),
]);

export const manifestSchema = z.strictObject({
  format: z.literal(PACKAGE_FORMAT),
  version: z.literal(PACKAGE_VERSION),
  name: short(120),
  media: z
    .array(z.strictObject({ key, file: z.string().regex(MEDIA_ENTRY_PATTERN) }))
    .max(MAX_PACKAGE_ENTRIES)
    .default([]),
  workTypes: z
    .array(z.strictObject({ key, name: short(80) }))
    .max(20)
    .default([]),
  pages: z.array(page).max(40).default([]),
  works: z.array(work).max(60).default([]),
  menus: z.partialRecord(z.enum(MENU_KEYS), z.array(menuItem).max(MENU_MAX_ITEMS)).default({}),
  theme: z
    .strictObject({
      logo: key.optional(),
      logoOnDark: key.optional(),
      headerCtaLabel: short(40).optional(),
      headerCtaHref: short(500).optional(),
      footerIntro: short(400).optional(),
      footerNavTitle: short(40).optional(),
      footerInfoTitle: short(40).optional(),
      footerLegalTitle: short(40).optional(),
    })
    .default({}),
});

export type PackageManifest = z.output<typeof manifestSchema>;
export type PackageManifestInput = z.input<typeof manifestSchema>;
export type PackagePage = PackageManifest["pages"][number];
export type PackageWork = PackageManifest["works"][number];
export type PackagePicture = z.output<typeof picture>;
