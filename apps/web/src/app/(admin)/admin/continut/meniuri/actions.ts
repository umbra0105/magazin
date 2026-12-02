"use server";

import { z } from "zod";
import { getMenuService } from "@/lib/cms-admin";
import { productFailure as failure, type ProductActionFailure } from "@/lib/product-action-support";
import { withPermission } from "@/lib/session";

/**
 * Acțiunile meniurilor (Faza 16a): salvarea cere `content.write`, căutarea țintelor `content.read`; validarea legăturilor,
 * auditul și invalidarea cache-ului sunt în serviciu.
 */

const saveInput = z.object({
  menus: z.array(z.object({ key: z.string().max(40), items: z.unknown() })).max(3),
});

/** Erorile unui meniu ajung la câmpurile lui: calea primește cheia meniului în față. */
function forMenu(key: string, result: ProductActionFailure): ProductActionFailure {
  if (!result.fields) return result;
  return {
    ...result,
    fields: Object.fromEntries(
      Object.entries(result.fields).map(([path, message]) => [`${key}.${path}`, message]),
    ),
  };
}

export const saveContentMenus = withPermission(
  "content.write",
  async (input: unknown, subject) => {
    const saved: string[] = [];
    try {
      const { menus } = saveInput.parse(input);
      for (const menu of menus) {
        try {
          await getMenuService().save(subject, menu.key, menu.items);
          saved.push(menu.key);
        } catch (error) {
          return { ...forMenu(menu.key, failure(error)), saved };
        }
      }
      return { ok: true as const, saved };
    } catch (error) {
      return { ...failure(error), saved };
    }
  },
  { action: "cms.menu.update", entity: "menu" },
);

export const searchMenuTargets = withPermission(
  "content.read",
  async (input: unknown, subject) => {
    try {
      const { linkType, q } = z
        .object({ linkType: z.string(), q: z.string().max(120) })
        .parse(input);
      return {
        ok: true as const,
        results: await getMenuService().searchTargets(subject, linkType, q),
      };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "cms.menu.search", entity: "menu" },
);
