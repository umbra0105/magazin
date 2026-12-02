import type { Prisma } from "@ecom/db";
import { cmsHomeTextsRo } from "@ecom/shared/cms-texts-ro";
import type { SeedDb } from "../seed/base-seed";
import { HOME_PAGE_KEY, MENU_DEFAULT_DEPTH, MENU_KEYS } from "./constants";
import { DEFAULT_MENU_ITEMS, defaultHomeBlocks } from "./defaults";

/**
 * Conținutul cu care pornește un magazin: pagina de start publicată (aceeași ca înainte de CMS) și cele trei meniuri.
 * Idempotent și NEDISTRUCTIV: creează doar ce lipsește. O pagină de start sau un meniu care există nu se mai atinge,
 * deci modificările din admin (inclusiv un meniu golit) rămân.
 */
export async function seedCmsDefaults(db: SeedDb): Promise<void> {
  if (!(await db.page.findUnique({ where: { key: HOME_PAGE_KEY }, select: { id: true } }))) {
    const content = defaultHomeBlocks() as unknown as Prisma.InputJsonValue;
    await db.page.create({
      data: {
        key: HOME_PAGE_KEY,
        title: cmsHomeTextsRo.pageTitle,
        draftContent: content,
        status: "published",
        publishedContent: content,
        publishedTitle: cmsHomeTextsRo.pageTitle,
        publishedNoindex: false,
        publishedAt: new Date(),
      },
    });
  }
  for (const key of MENU_KEYS) {
    if (await db.menu.findUnique({ where: { key }, select: { id: true } })) continue;
    await db.menu.create({
      data: {
        key,
        maxDepth: MENU_DEFAULT_DEPTH[key],
        items: {
          create: DEFAULT_MENU_ITEMS[key].map((item, position) => ({
            position,
            label: item.label,
            linkType: "url",
            url: item.url,
          })),
        },
      },
    });
  }
}
