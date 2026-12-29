import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import {
  STORE_TEXTS_TAG,
  StoreContentService,
  createStoreAppearance,
  type StorePublic,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getLogger } from "@ecom/shared";
import { setPublishedTexts } from "@/messages/editable/text-store";
import { textEntry } from "@/messages/editable/registry";
import { getAdminWrites, getAudit } from "./admin-writes";
import { getMenuService } from "./cms-admin";
import { getSettings } from "./services";

/** Ciorna și textele publicate ale magazinului (textele, meniurile, antetul, subsolul și logo-ul editate pe site). */
export const getStoreContentService = (): StoreContentService =>
  new StoreContentService({
    db: getDb(),
    audit: getAudit(),
    menus: getMenuService(),
    appearance: createStoreAppearance({ settings: getSettings(), writes: getAdminWrites() }),
    textRule: (key) => {
      const entry = textEntry(key);
      return entry && { original: entry.original, vars: entry.vars, locked: entry.locked !== null };
    },
    invalidate: (tags) => {
      for (const tag of tags) revalidateTag(tag);
      // textele apar pe orice pagină, deci paginile păstrate în cache se refac toate
      revalidatePath("/", "layout");
    },
  });

const readPublicCached = unstable_cache(
  () => getStoreContentService().publicTexts(),
  ["store-texts"],
  { tags: [STORE_TEXTS_TAG], revalidate: 300 },
);

const NOTHING: StorePublic = { texts: {}, logoMediaId: null };

/**
 * Ce a publicat administratorul, din cache (nu se citește baza de date la fiecare vizită și deloc pentru fiecare text).
 * Fără bază de date, magazinul rămâne cu textele din cod. Textele se și pun la dispoziția mesajelor de pe server.
 */
export async function loadPublishedStore(): Promise<StorePublic> {
  try {
    const published = await readPublicCached();
    setPublishedTexts(published.texts);
    return published;
  } catch (error) {
    getLogger().warn({ err: error }, "nu pot citi textele publicate, folosesc textele din cod");
    return NOTHING;
  }
}
