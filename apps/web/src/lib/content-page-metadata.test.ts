import { beforeEach, describe, expect, it, vi } from "vitest";
import { generateMetadata } from "@/app/(storefront)/[slug]/page";
import type { PageView } from "@/lib/cms";

/**
 * Metadatele paginilor de conținut (Faza 16a): titlu, descriere, adresă canonică și «noindex», toate din varianta publicată.
 * O pagină care nu există public nu dă niciun metadat.
 */
const published = vi.hoisted(() => ({ page: null as unknown }));

vi.mock("@/lib/cms", () => ({ getContentPage: async () => published.page }));
vi.mock("@/lib/storefront-chrome", () => ({
  getStorefrontChrome: async () => ({ storeName: "Magazin de probă", tagline: "Slogan de probă" }),
}));
vi.mock("@/lib/storefront-catalog", () => ({ getStorefrontFormat: async () => ({}) }));
vi.mock("@/components/blocks/block-renderer", () => ({ BlockRenderer: () => null }));

const page = (change: Partial<PageView> = {}): PageView => ({
  slug: "despre-probe",
  title: "Despre {magazin}",
  seoTitle: null,
  seoDescription: null,
  noindex: false,
  blocks: [],
  images: {},
  ...change,
});

async function metadata() {
  return generateMetadata({ params: Promise.resolve({ slug: "despre-probe" }) });
}

describe("metadatele unei pagini de conținut", () => {
  beforeEach(() => {
    published.page = page();
  });

  it("titlul (cu semnele înlocuite) și adresa canonică; fără «noindex» pagina se indexează", async () => {
    const result = await metadata();
    expect(result.title).toBe("Despre Magazin de probă");
    expect(result.alternates?.canonical).toBe("/despre-probe");
    expect(result.robots).toBeUndefined();
  });

  it("«noindex» cere motoarelor de căutare să nu indexeze pagina", async () => {
    published.page = page({ noindex: true });
    expect((await metadata()).robots).toEqual({ index: false, follow: true });
  });

  it("titlul și descrierea pentru motoarele de căutare au prioritate", async () => {
    published.page = page({ seoTitle: "Titlu SEO", seoDescription: "Descriere {slogan}" });
    const result = await metadata();
    expect(result.title).toBe("Titlu SEO");
    expect(result.description).toBe("Descriere Slogan de probă");
  });

  it("o pagină care nu există public nu are metadate", async () => {
    published.page = null;
    expect(await metadata()).toEqual({});
  });
});
