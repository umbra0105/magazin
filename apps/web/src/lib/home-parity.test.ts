import { defaultHomeBlocks } from "@ecom/core";
import { prerender } from "react-dom/static.edge";
import { describe, expect, it, vi } from "vitest";
import expected from "./home-parity.expected.json";
import {
  PARITY_BRANDS,
  PARITY_CHROME,
  PARITY_COMPANY,
  PARITY_FORMAT,
  PARITY_PRODUCTS,
} from "./home-parity.fixtures";

/**
 * PARITATE cu pagina de start de dinaintea CMS-ului (Faza 16a). `home-parity.expected.json` este HTML-ul și metadatele
 * produse de `app/(storefront)/page.tsx` de pe `main` (commit `72b2ead`) pe datele din `home-parity.fixtures.ts`, capturate
 * ÎNAINTE de schimbare. Pagina din blocuri, pornită din compoziția seed-ului, trebuie să dea exact același rezultat:
 * conținut, ordine, adrese, `h1`, date structurate și metadate. Datele vin din module simulate (fără bază).
 */
vi.mock("@ecom/config", async (original) => ({
  ...(await original<object>()),
  loadEnv: () => ({ APP_URL: "https://magazin.test" }),
}));
vi.mock("@/lib/storefront-chrome", () => ({ getStorefrontChrome: async () => PARITY_CHROME }));
// recenziile (Faza 17b) sunt oprite în aceste teste: cardurile nu primesc evaluări, iar HTML-ul rămâne cel de dinainte
vi.mock("@/lib/review-ratings", () => ({ readCardRatings: async () => new Map() }));
vi.mock("@/lib/services", () => ({
  getSettings: () => ({ getGroup: async () => PARITY_COMPANY }),
}));
vi.mock("@/lib/storefront-catalog", () => ({
  getStorefrontFormat: async () => PARITY_FORMAT,
  listProductsCached: async () => PARITY_PRODUCTS,
  listBrandsCached: async () => PARITY_BRANDS,
  formatPrice: (n: number) => `${n} bani`,
}));
vi.mock("@/lib/cms", () => ({
  getHomePage: async () => ({
    slug: null,
    title: "",
    seoTitle: null,
    seoDescription: null,
    noindex: false,
    blocks: defaultHomeBlocks(),
    images: {},
  }),
}));

async function renderHome() {
  const page = await import("@/app/(storefront)/page");
  const { prelude } = await prerender(await page.default());
  return { html: await new Response(prelude).text(), metadata: await page.generateMetadata() };
}

describe("pagina de start din blocuri, pornită din seed", () => {
  it(
    "dă exact HTML-ul și metadatele paginii de start de dinaintea CMS-ului",
    { timeout: 60_000 },
    async () => {
      const current = await renderHome();
      expect(current.html).toBe(expected.html);
      expect(JSON.parse(JSON.stringify(current.metadata))).toEqual(expected.metadata);
    },
  );

  it("are un singur h1", { timeout: 60_000 }, async () => {
    const { html } = await renderHome();
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
  });
});
