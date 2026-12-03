import { createElement, type ReactNode } from "react";
import { prerender } from "react-dom/static.edge";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AnnouncementBar } from "@ecom/ui";
import type * as Core from "@ecom/core";
import type { PublicBanner } from "@ecom/core";

/**
 * Bannerele în vitrină (Faza 16c): fără banner activ, anunțul din setări se desenează exact ca înainte; un banner viitor
 * nu se vede, unul expirat dispare, chiar dacă lista din cache a fost citită cât era activ; cache-ul se reîmprospătează în
 * cel mult 60 de secunde. Momentele pleacă din `NOW`, pus în ceasul testului.
 */
const state = vi.hoisted(() => ({
  list: [] as unknown[],
  options: [] as { tags?: string[]; revalidate?: number }[],
}));

vi.mock("next/cache", () => ({
  unstable_cache: (
    read: () => unknown,
    _keys: string[],
    options: { tags?: string[]; revalidate?: number },
  ) => {
    state.options.push(options);
    return read;
  },
}));
vi.mock("@ecom/core", async (original) => ({
  ...(await original<typeof Core>()),
  readBannerCandidates: async () => state.list,
}));
vi.mock("@ecom/db", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/media", () => ({ getStorage: () => ({}) }));

const NOW = Date.UTC(2031, 4, 10, 12, 0, 0);
const MINUTE = 60_000;

const banner = (over: Partial<PublicBanner> = {}): PublicBanner => ({
  id: "b1",
  placement: "home-top",
  title: "Reduceri de sezon",
  text: "Doar săptămâna asta",
  href: "/magazin",
  tone: "brand",
  startsAt: null,
  endsAt: null,
  priority: 0,
  isActive: true,
  image: null,
  ...over,
});

async function html(node: ReactNode): Promise<string> {
  const { prelude } = await prerender(node);
  return new Response(prelude).text();
}

const load = async () => ({
  ...(await import("@/lib/banners")),
  ...(await import("./announcement-slot")),
  ...(await import("./campaign-slot")),
});

beforeAll(async () => {
  await load();
}, 60_000);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
  state.list = [];
});
afterEach(() => vi.useRealTimers());

describe("bannerul activ al unui loc", () => {
  it("unul viitor nu se vede până la start; unul expirat dispare, din aceeași listă citită", async () => {
    const { getActiveBanner } = await load();
    state.list = [banner({ startsAt: NOW + MINUTE, endsAt: NOW + 2 * MINUTE })];
    expect(await getActiveBanner("home-top")).toBeNull();
    vi.setSystemTime(NOW + MINUTE);
    expect((await getActiveBanner("home-top"))?.id).toBe("b1");
    vi.setSystemTime(NOW + 2 * MINUTE);
    expect(await getActiveBanner("home-top")).toBeNull();
  });

  it("lista se reîmprospătează în cel mult 60 de secunde și are eticheta conținutului", async () => {
    await load();
    const options = state.options.at(-1);
    expect(options?.revalidate).toBeLessThanOrEqual(60);
    expect(options?.tags).toContain("cms");
  });
});

describe("anunțul din cadrul vitrinei", () => {
  const permanent = { text: "Anunțul din setări", href: "/livrare", tone: "neutral" as const };

  it("paritate: fără banner activ, același obiect și același HTML ca anunțul din setări", async () => {
    const { chromeAnnouncement, AnnouncementSlot } = await load();
    expect(chromeAnnouncement(permanent, null)).toBe(permanent);
    expect(chromeAnnouncement(null, null)).toBeNull();
    const before = await html(
      createElement(AnnouncementBar, {
        label: "Anunț",
        text: permanent.text,
        href: permanent.href,
        tone: permanent.tone,
      }),
    );
    expect(await html(createElement(AnnouncementSlot, { announcement: permanent }))).toBe(before);
    expect(await html(createElement(AnnouncementSlot, { announcement: null }))).toBe("");
  });

  it("un banner de anunț activ are prioritate peste anunțul din setări", async () => {
    const { chromeAnnouncement, AnnouncementSlot } = await load();
    const shown = chromeAnnouncement(
      permanent,
      banner({ placement: "announcement", text: "Programat", href: null, endsAt: NOW + MINUTE }),
    );
    expect(shown).toMatchObject({ text: "Programat", href: "", until: NOW + MINUTE });
    const out = await html(createElement(AnnouncementSlot, { announcement: shown }));
    expect(out).toContain("Programat");
    expect(out).not.toContain("Anunțul din setări");
  });
});

describe("bannerul de campanie", () => {
  it("fără banner nu desenează nimic", async () => {
    const { campaignView } = await load();
    expect(await campaignView("home-top")).toBeNull();
  });

  it("titlul e un h2, legătura externă are rel, imaginea de telefon e o sursă separată", async () => {
    const { campaignView } = await load();
    const image = (name: string) => ({
      src: `/media/${name}.webp`,
      srcSet: null,
      width: 8,
      height: 4,
    });
    state.list = [
      banner({
        href: "https://exemplu.test/oferta",
        image: { alt: "O piscină", desktop: image("lat"), mobile: image("ingust") },
      }),
    ];
    const out = await html(await campaignView("home-top"));
    expect(out).toMatch(/<h2[^>]*>Reduceri de sezon<\/h2>/);
    expect(out).not.toContain("<h1");
    expect(out).toContain('rel="noopener noreferrer"');
    expect(out).toContain('alt="O piscină"');
    expect(out).toMatch(/<source[^>]+srcSet="\/media\/ingust\.webp"/i);
  });

  it("o adresă nesigură nu devine legătură", async () => {
    const { campaignView } = await load();
    state.list = [banner({ href: "javascript:alert(1)" })];
    const out = await html(await campaignView("home-top"));
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain("<a ");
  });
});
