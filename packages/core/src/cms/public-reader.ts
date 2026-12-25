import { getLogger } from "@ecom/shared";
import type { Db } from "../db-tx";
import { parseStoredBlocks } from "./blocks/content";
import type { Block } from "./blocks/definitions";
import { HOME_PAGE_KEY, type MenuKey } from "./constants";
import { publicItems, readMenus, type PublicMenuItem } from "./menu-read";
import { isPageSlugShape } from "./page-slug";

/**
 * Cititorul PUBLIC al conținutului: selectează DOAR coloanele `published*` ale paginilor publicate. Ciorna nu e citită
 * niciodată aici, deci nu poate ajunge în vitrină, în sitemap sau în cache.
 */

export interface PublicPage {
  id: string;
  /** `null` la pagina de start. */
  slug: string | null;
  title: string;
  seoTitle: string | null;
  seoDescription: string | null;
  noindex: boolean;
  publishedAt: Date;
  blocks: Block[];
}

const PUBLIC_FIELDS = {
  id: true,
  status: true,
  publishedSlug: true,
  publishedTitle: true,
  publishedSeoTitle: true,
  publishedSeoDescription: true,
  publishedNoindex: true,
  publishedAt: true,
  publishedContent: true,
} as const;

interface PublicRow {
  id: string;
  status: string;
  publishedSlug: string | null;
  publishedTitle: string | null;
  publishedSeoTitle: string | null;
  publishedSeoDescription: string | null;
  publishedNoindex: boolean | null;
  publishedAt: Date | null;
  publishedContent: unknown;
}

function toPublic(row: PublicRow | null): PublicPage | null {
  if (
    !row ||
    row.status !== "published" ||
    row.publishedTitle === null ||
    row.publishedAt === null
  ) {
    return null;
  }
  const { blocks, skipped } = parseStoredBlocks(row.publishedContent);
  if (skipped.length > 0) {
    getLogger().warn(
      { pageId: row.id, skipped },
      "pagina publicată are blocuri care nu se pot citi; le sar",
    );
  }
  return {
    id: row.id,
    slug: row.publishedSlug,
    title: row.publishedTitle,
    seoTitle: row.publishedSeoTitle,
    seoDescription: row.publishedSeoDescription,
    noindex: row.publishedNoindex ?? false,
    publishedAt: row.publishedAt,
    blocks,
  };
}

export class CmsPublicReader {
  constructor(private readonly db: Db) {}

  /** Pagina publicată de la «/<slug>», sau `null` (inexistentă, ciornă, retrasă, formă greșită). */
  async getPublishedPage(slug: string): Promise<PublicPage | null> {
    if (!isPageSlugShape(slug)) return null;
    return toPublic(
      await this.db.page.findFirst({
        where: { publishedSlug: slug, status: "published", key: null },
        select: PUBLIC_FIELDS,
      }),
    );
  }

  async getPublishedHome(): Promise<PublicPage | null> {
    return toPublic(
      await this.db.page.findFirst({
        where: { key: HOME_PAGE_KEY, status: "published" },
        select: PUBLIC_FIELDS,
      }),
    );
  }

  /** Adresele paginilor publicate (și cele neindexabile): legăturile din secțiunile de prezentare apar doar spre ele. */
  async listPublishedSlugs(): Promise<string[]> {
    const rows = await this.db.page.findMany({
      where: { status: "published", key: null },
      select: { publishedSlug: true },
      take: 10_000,
    });
    return rows.flatMap((row) => (row.publishedSlug ? [row.publishedSlug] : []));
  }

  /** Paginile din harta sitului: publicate și indexabile (pagina de start e deja «/»). */
  async listSitemapPages(): Promise<{ slug: string; publishedAt: Date }[]> {
    const rows = await this.db.page.findMany({
      where: { status: "published", publishedNoindex: false, key: null },
      select: { publishedSlug: true, publishedAt: true },
      orderBy: { publishedSlug: "asc" },
      take: 10_000,
    });
    return rows.flatMap((row) =>
      row.publishedSlug && row.publishedAt
        ? [{ slug: row.publishedSlug, publishedAt: row.publishedAt }]
        : [],
    );
  }

  async getMenus(): Promise<Record<MenuKey, PublicMenuItem[]>> {
    const menus = await readMenus(this.db);
    return Object.fromEntries(menus.map((menu) => [menu.key, publicItems(menu.items)])) as Record<
      MenuKey,
      PublicMenuItem[]
    >;
  }
}
