import type { PrismaClient } from "@ecom/db";
import type { MediaUsage, MediaUsageProvider } from "../media/usage";
import { HOME_PAGE_KEY } from "./constants";

export const PAGE_MEDIA_USAGE_PROVIDER = "page-media";

/**
 * Paginile care folosesc fișierul, în ciornă SAU în varianta publicată (`PageMedia` e reuniunea lor, ținută la zi la
 * scriere). Refuzul ștergerii numește pagina și duce la editarea ei.
 */
export function createPageMediaUsageProvider(
  db: Pick<PrismaClient, "pageMedia">,
): MediaUsageProvider {
  return {
    name: PAGE_MEDIA_USAGE_PROVIDER,
    async findUsages(mediaIds) {
      const out = new Map<string, MediaUsage[]>();
      if (mediaIds.length === 0) return out;
      const rows = await db.pageMedia.findMany({
        where: { mediaId: { in: [...mediaIds] } },
        select: { mediaId: true, page: { select: { id: true, key: true, title: true } } },
        orderBy: [{ page: { title: "asc" } }, { pageId: "asc" }],
      });
      for (const row of rows) {
        out.set(row.mediaId, [
          ...(out.get(row.mediaId) ?? []),
          {
            kind: "page",
            label: row.page.key === HOME_PAGE_KEY ? "Pagina de start" : `Pagină: ${row.page.title}`,
            href: `/admin/continut/pagini/${row.page.id}`,
          },
        ]);
      }
      return out;
    },
  };
}

export const BLOG_MEDIA_USAGE_PROVIDER = "blog-media";

/** Articolele care folosesc fișierul (copertă sau în text), în orice stare; refuzul ștergerii le numește. */
export function createBlogMediaUsageProvider(
  db: Pick<PrismaClient, "blogPostMedia">,
): MediaUsageProvider {
  return {
    name: BLOG_MEDIA_USAGE_PROVIDER,
    async findUsages(mediaIds) {
      const out = new Map<string, MediaUsage[]>();
      if (mediaIds.length === 0) return out;
      const rows = await db.blogPostMedia.findMany({
        where: { mediaId: { in: [...mediaIds] } },
        select: { mediaId: true, post: { select: { id: true, title: true } } },
        orderBy: [{ post: { title: "asc" } }, { postId: "asc" }],
      });
      for (const row of rows) {
        out.set(row.mediaId, [
          ...(out.get(row.mediaId) ?? []),
          {
            kind: "blog_post",
            label: `Articol: ${row.post.title}`,
            href: `/admin/continut/blog/${row.post.id}`,
          },
        ]);
      }
      return out;
    },
  };
}

export const BANNER_MEDIA_USAGE_PROVIDER = "banner-media";

/** Bannerele care folosesc fișierul, active sau oprite; refuzul ștergerii le numește și duce la editarea lor. */
export function createBannerMediaUsageProvider(
  db: Pick<PrismaClient, "bannerMedia">,
): MediaUsageProvider {
  return {
    name: BANNER_MEDIA_USAGE_PROVIDER,
    async findUsages(mediaIds) {
      const out = new Map<string, MediaUsage[]>();
      if (mediaIds.length === 0) return out;
      const rows = await db.bannerMedia.findMany({
        where: { mediaId: { in: [...mediaIds] } },
        select: { mediaId: true, banner: { select: { id: true, name: true } } },
        orderBy: [{ banner: { name: "asc" } }, { bannerId: "asc" }],
      });
      for (const row of rows) {
        out.set(row.mediaId, [
          ...(out.get(row.mediaId) ?? []),
          {
            kind: "banner",
            label: `Banner: ${row.banner.name}`,
            href: `/admin/continut/bannere/${row.banner.id}`,
          },
        ]);
      }
      return out;
    },
  };
}

export const BLOCK_PRESET_MEDIA_USAGE_PROVIDER = "block-preset-media";

/** Blocurile salvate care folosesc fișierul; refuzul ștergerii le numește și duce la lista lor. */
export function createBlockPresetMediaUsageProvider(
  db: Pick<PrismaClient, "blockPresetMedia">,
): MediaUsageProvider {
  return {
    name: BLOCK_PRESET_MEDIA_USAGE_PROVIDER,
    async findUsages(mediaIds) {
      const out = new Map<string, MediaUsage[]>();
      if (mediaIds.length === 0) return out;
      const rows = await db.blockPresetMedia.findMany({
        where: { mediaId: { in: [...mediaIds] } },
        select: { mediaId: true, preset: { select: { name: true } } },
        orderBy: [{ preset: { name: "asc" } }, { presetId: "asc" }],
      });
      for (const row of rows) {
        out.set(row.mediaId, [
          ...(out.get(row.mediaId) ?? []),
          {
            kind: "block_preset",
            label: `Bloc salvat: ${row.preset.name}`,
            href: "/admin/continut/blocuri",
          },
        ]);
      }
      return out;
    },
  };
}
