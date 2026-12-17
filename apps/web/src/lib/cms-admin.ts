import { revalidateTag } from "next/cache";
import {
  BannerService,
  BlogService,
  FaqService,
  MenuService,
  PageService,
  PresetService,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import "@/extensions-map/blocks"; // înregistrează blocurile din extensii (Faza 19) înainte de orice scriere de pagini
import { getAudit } from "./admin-writes";
import { getSettings } from "./services";

/**
 * Serviciile de conținut din admin: audit și invalidarea cache-ului vitrinei (`revalidateTag`). Permisiunile se verifică
 * în servicii (și, la acțiuni, în `withPermission`).
 */
const deps = () => ({
  db: getDb(),
  audit: getAudit(),
  invalidate: (tags: readonly string[]) => {
    for (const tag of tags) revalidateTag(tag);
  },
});

export const getPageService = (): PageService =>
  new PageService({
    ...deps(),
    identity: async () => {
      const general = await getSettings().getGroup("general");
      return { storeName: general.storeName, tagline: general.storeTagline };
    },
  });
export const getMenuService = (): MenuService => new MenuService(deps());
export const getPresetService = (): PresetService => new PresetService(deps());
export const getBlogService = (): BlogService =>
  new BlogService({
    ...deps(),
    getTimeZone: async () => (await getSettings().getGroup("regional")).timezone,
  });
export const getFaqService = (): FaqService => new FaqService(deps());
export const getBannerService = (): BannerService =>
  new BannerService({
    ...deps(),
    getTimeZone: async () => (await getSettings().getGroup("regional")).timezone,
  });
