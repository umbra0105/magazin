import type { PrismaClient } from "@ecom/db";
import type { MediaUsage, MediaUsageProvider } from "../media/usage";

export const PORTFOLIO_MEDIA_USAGE_PROVIDER = "portfolio-media";

/** Lucrările care folosesc fișierul, ciorne sau publicate; refuzul ștergerii le numește și duce la editarea lor. */
export function createPortfolioMediaUsageProvider(
  db: Pick<PrismaClient, "portfolioWorkMedia">,
): MediaUsageProvider {
  return {
    name: PORTFOLIO_MEDIA_USAGE_PROVIDER,
    async findUsages(mediaIds) {
      const out = new Map<string, MediaUsage[]>();
      if (mediaIds.length === 0) return out;
      const rows = await db.portfolioWorkMedia.findMany({
        where: { mediaId: { in: [...mediaIds] } },
        select: { mediaId: true, work: { select: { id: true, title: true } } },
        orderBy: [{ work: { title: "asc" } }, { workId: "asc" }],
      });
      for (const row of rows) {
        out.set(row.mediaId, [
          ...(out.get(row.mediaId) ?? []),
          {
            kind: "portfolio_work",
            label: `Lucrare: ${row.work.title}`,
            href: `/admin/continut/lucrari/${row.work.id}`,
          },
        ]);
      }
      return out;
    },
  };
}
