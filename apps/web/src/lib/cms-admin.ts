import { revalidateTag } from "next/cache";
import { MenuService, PageService } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getAudit } from "./admin-writes";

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

export const getPageService = (): PageService => new PageService(deps());
export const getMenuService = (): MenuService => new MenuService(deps());
