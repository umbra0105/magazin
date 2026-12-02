import { describe, expect, it } from "vitest";
import { bannerStatus, isBannerLive, pickBanner, type BannerTiming } from "./banner-rules";

/** Regulile de afișare ale bannerelor (funcții pure): toate momentele pleacă din același `NOW` injectat. */
const NOW = Date.UTC(2031, 4, 10, 12, 0, 0);
const HOUR = 3_600_000;

const banner = (over: Partial<BannerTiming & { id: string; placement: string }> = {}) => ({
  id: "a",
  placement: "home-top",
  isActive: true,
  priority: 0,
  startsAt: null,
  endsAt: null,
  ...over,
});

describe("intervalul unui banner", () => {
  const window = banner({ startsAt: NOW, endsAt: NOW + HOUR });

  it("înaintea startului nu se vede; de la start până înaintea sfârșitului se vede; de la sfârșit nu", () => {
    expect(isBannerLive(window, NOW - 1)).toBe(false);
    expect(isBannerLive(window, NOW)).toBe(true);
    expect(isBannerLive(window, NOW + HOUR - 1)).toBe(true);
    expect(isBannerLive(window, NOW + HOUR)).toBe(false);
    expect(isBannerLive(window, NOW + 2 * HOUR)).toBe(false);
  });

  it("capetele lipsă nu limitează; un banner oprit nu se vede niciodată", () => {
    expect(isBannerLive(banner(), NOW)).toBe(true);
    expect(isBannerLive(banner({ startsAt: NOW + 1 }), NOW)).toBe(false);
    expect(isBannerLive(banner({ endsAt: NOW }), NOW)).toBe(false);
    expect(isBannerLive(banner({ isActive: false }), NOW)).toBe(false);
  });

  it("starea din admin: oprit, programat, activ, expirat", () => {
    expect(bannerStatus(banner({ isActive: false, endsAt: NOW - 1 }), NOW)).toBe("off");
    expect(bannerStatus(banner({ startsAt: NOW + 1 }), NOW)).toBe("scheduled");
    expect(bannerStatus(window, NOW)).toBe("live");
    expect(bannerStatus(window, NOW + HOUR)).toBe("expired");
  });
});

describe("un singur banner pe loc", () => {
  it("doar de pe locul cerut și doar cele în interval", () => {
    const list = [
      banner({ id: "alt-loc", placement: "category-top", priority: 9 }),
      banner({ id: "viitor", startsAt: NOW + HOUR, priority: 9 }),
      banner({ id: "expirat", endsAt: NOW - 1, priority: 9 }),
      banner({ id: "oprit", isActive: false, priority: 9 }),
      banner({ id: "bun" }),
    ];
    expect(pickBanner(list, "home-top", NOW)?.id).toBe("bun");
    expect(pickBanner(list, "announcement", NOW)).toBeNull();
  });

  it("câștigă prioritatea cea mai mare", () => {
    const list = [banner({ id: "mic", priority: 1 }), banner({ id: "mare", priority: 5 })];
    expect(pickBanner(list, "home-top", NOW)?.id).toBe("mare");
    expect(pickBanner([...list].reverse(), "home-top", NOW)?.id).toBe("mare");
  });

  it("la prioritate egală, startul cel mai recent (fără start = cel mai vechi), apoi identificatorul", () => {
    const list = [
      banner({ id: "fara-start" }),
      banner({ id: "vechi", startsAt: NOW - 2 * HOUR }),
      banner({ id: "recent", startsAt: NOW - HOUR }),
    ];
    expect(pickBanner(list, "home-top", NOW)?.id).toBe("recent");
    const tied = [banner({ id: "b", startsAt: NOW }), banner({ id: "a", startsAt: NOW })];
    expect(pickBanner(tied, "home-top", NOW)?.id).toBe("a");
    expect(pickBanner([...tied].reverse(), "home-top", NOW)?.id).toBe("a");
  });
});
