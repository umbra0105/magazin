/**
 * Regulile de afișare ale bannerelor (Faza 16c), pure: pe fiecare loc se vede UN singur banner, cel pornit și în interval,
 * cu prioritatea cea mai mare; la egalitate startul cel mai recent, apoi identificatorul. Momentele sunt milisecunde
 * (datele trec prin cache-ul vitrinei).
 */

export const BANNER_PLACEMENTS = ["announcement", "home-top", "category-top"] as const;
export type BannerPlacement = (typeof BANNER_PLACEMENTS)[number];

export const BANNER_NAME_MAX = 80;
export const BANNER_TITLE_MAX = 120;
export const BANNER_TEXT_MAX = 300;
export const BANNER_ALT_MAX = 160;
export const BANNER_PRIORITY_MAX = 1000;

export interface BannerTiming {
  isActive: boolean;
  priority: number;
  startsAt: number | null;
  /** Primul moment în care nu se mai vede. */
  endsAt: number | null;
}

export function isBannerLive(banner: BannerTiming, now: number): boolean {
  return (
    banner.isActive &&
    (banner.startsAt === null || banner.startsAt <= now) &&
    (banner.endsAt === null || now < banner.endsAt)
  );
}

export type BannerStatus = "off" | "scheduled" | "live" | "expired";

export function bannerStatus(banner: BannerTiming, now: number): BannerStatus {
  if (!banner.isActive) return "off";
  if (banner.endsAt !== null && banner.endsAt <= now) return "expired";
  if (banner.startsAt !== null && banner.startsAt > now) return "scheduled";
  return "live";
}

export function pickBanner<T extends BannerTiming & { id: string; placement: string }>(
  banners: readonly T[],
  placement: BannerPlacement,
  now: number,
): T | null {
  const live = banners.filter((b) => b.placement === placement && isBannerLive(b, now));
  live.sort(
    (a, b) =>
      b.priority - a.priority ||
      (b.startsAt ?? Number.MIN_SAFE_INTEGER) - (a.startsAt ?? Number.MIN_SAFE_INTEGER) ||
      (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
  );
  return live[0] ?? null;
}
