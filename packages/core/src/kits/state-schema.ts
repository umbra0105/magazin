import { z } from "zod";
import { brandingConfigSchema } from "../branding/tokens";
import { KIT_TEXT_IDS } from "./ids";

/**
 * Ce ține minte kitul în setările `kitState.*`, ca schimbarea între aspectul standard și kit să nu piardă nimic: cele două
 * «fețe» ale magazinului (pagina de start și meniurile) și paginile de servicii create de kit. Blocurile se validează din nou
 * la punerea la loc, deci aici sunt doar o listă.
 */

const pageContent = {
  title: z.string(),
  seoTitle: z.string(),
  seoDescription: z.string(),
  noindex: z.boolean(),
  blocks: z.array(z.unknown()),
};

/** Ciorna unei pagini și, separat, ce vedeau vizitatorii (`null` = nepublicată). */
export const savedPageSchema = z.object({
  ...pageContent,
  published: z.object(pageContent).nullable(),
});
export type SavedPage = z.output<typeof savedPageSchema>;

export interface SavedMenuItem {
  label: string;
  linkType: string;
  targetId: string | null;
  url: string | null;
  openInNewTab: boolean;
  children: SavedMenuItem[];
}

const savedMenuItemSchema: z.ZodType<SavedMenuItem> = z.lazy(() =>
  z.object({
    label: z.string(),
    linkType: z.string(),
    targetId: z.string().nullable(),
    url: z.string().nullable(),
    openInNewTab: z.boolean(),
    children: z.array(savedMenuItemSchema),
  }),
);

const savedSite = {
  home: savedPageSchema.nullable(),
  headerExtra: z.array(savedMenuItemSchema),
  footerInfo: z.array(savedMenuItemSchema),
};

/** Magazinul de dinainte de kit. */
export const standardSiteSchema = z.object(savedSite);
export type SavedSite = z.output<typeof standardSiteSchema>;

/** Magazinul cu kit, așa cum era când s-a revenit la aspectul standard. */
export const kitSiteSchema = z.object({
  ...savedSite,
  theme: brandingConfigSchema,
  textsId: z.enum(KIT_TEXT_IDS),
  /** Paginile de servicii care erau publicate; `pending` doar dacă aveau modificări nepublicate. */
  republish: z.array(z.object({ id: z.string(), pending: savedPageSchema.nullable() })),
});
export type SavedKitSite = z.output<typeof kitSiteSchema>;

/** Paginile create de kit; `slug` = adresa de pornire din setul de texte (proprietarul o poate schimba). */
export const kitPagesSchema = z.array(
  z.object({ id: z.string(), textsId: z.enum(KIT_TEXT_IDS), slug: z.string() }),
);
export type KitPages = z.output<typeof kitPagesSchema>;
