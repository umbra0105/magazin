import type { StorageDriver } from "@ecom/integrations";
import type { Db } from "../db-tx";
import type { AnnouncementTone } from "../storefront/appearance";
import type { BannerPlacement, BannerTiming } from "./banner-rules";
import { resolvePageImages, type PageImage } from "./public-images";

/**
 * Bannerele pentru vitrină: cele pornite care nu s-au încheiat încă, cu intervalul lor. Care se VEDE se hotărăște la
 * fiecare afișare, cu ora de atunci (`pickBanner`), deci lista poate sta în cache: un banner viitor nu apare înainte de
 * start, iar unul expirat nu rămâne. Numele intern nu iese.
 */
export interface PublicBanner extends BannerTiming {
  id: string;
  placement: BannerPlacement;
  title: string | null;
  text: string | null;
  href: string | null;
  tone: AnnouncementTone;
  image: { alt: string; desktop: PageImage; mobile: PageImage | null } | null;
}

/** Plafon tehnic: bannerele pornite și neîncheiate ale unui magazin. */
const LIMIT = 200;

export async function readBannerCandidates(
  db: Db,
  storage: StorageDriver,
  at: Date,
): Promise<PublicBanner[]> {
  const rows = await db.banner.findMany({
    where: { isActive: true, OR: [{ endsAt: null }, { endsAt: { gt: at } }] },
    orderBy: [{ priority: "desc" }, { startsAt: { sort: "desc", nulls: "last" } }, { id: "asc" }],
    take: LIMIT,
    select: {
      id: true,
      placement: true,
      title: true,
      text: true,
      href: true,
      tone: true,
      startsAt: true,
      endsAt: true,
      priority: true,
      isActive: true,
      imageMediaId: true,
      imageMobileMediaId: true,
      imageAlt: true,
    },
  });
  const images = await resolvePageImages(
    db,
    storage,
    rows.flatMap((row) => [row.imageMediaId, row.imageMobileMediaId].filter((id) => id !== null)),
  );
  return rows.map((row) => {
    const desktop = row.imageMediaId ? images[row.imageMediaId] : undefined;
    const mobile = row.imageMobileMediaId ? images[row.imageMobileMediaId] : undefined;
    return {
      id: row.id,
      placement: row.placement as BannerPlacement,
      title: row.title,
      text: row.text,
      href: row.href,
      tone: row.tone === "neutral" ? "neutral" : "brand",
      startsAt: row.startsAt?.getTime() ?? null,
      endsAt: row.endsAt?.getTime() ?? null,
      priority: row.priority,
      isActive: row.isActive,
      image: desktop ? { alt: row.imageAlt ?? "", desktop, mobile: mobile ?? null } : null,
    };
  });
}
