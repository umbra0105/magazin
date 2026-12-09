import { describe, expect, it } from "vitest";
import type { FeedBuild, FeedConfig } from "./feed-reader";
import { FeedService } from "./feed-service";
import type { FeedItem } from "./feed-render";

/**
 * Serviciul feed-ului: setări → configurare, cache cu durată din setări și ceas injectat, o singură construire simultană.
 * Cititorul e fals: aici se verifică DOAR cache-ul și asamblarea; paritatea de preț e în testul de integrare.
 */
const T0 = new Date("2031-03-10T12:00:00Z").getTime();

function item(sku: string, price = "199.00 RON"): FeedItem {
  return {
    id: sku,
    itemGroupId: null,
    title: "T",
    description: "D",
    link: "https://magazin.test/produs/x",
    imageLink: "https://magazin.test/a.jpg",
    additionalImageLinks: [],
    availability: "in_stock",
    availabilityDate: null,
    price,
    salePrice: null,
    salePriceEffectiveDate: null,
    brand: null,
    gtin: "4006381333931",
    mpn: sku,
    condition: "new",
    googleProductCategory: null,
    productType: null,
    shippingWeight: null,
  };
}

function setup(over: { cacheMinutes?: number; maxPriceMinor?: number } = {}) {
  let clock = T0;
  let price = "199.00 RON";
  let builds = 0;
  const configs: FeedConfig[] = [];
  const settings = {
    cacheMinutes: over.cacheMinutes ?? 15,
    maxPriceMinor: over.maxPriceMinor ?? 5_000_000,
  };
  const service = new FeedService({
    reader: {
      async build(config): Promise<FeedBuild> {
        builds += 1;
        configs.push(config);
        await Promise.resolve();
        return {
          items: [item("SKU-1", price)],
          excluded: [],
          warnings: [],
          generatedAt: new Date(clock),
        };
      },
    },
    settings: {
      async getGroup(group: string) {
        const values: Record<string, unknown> = {
          general: { storeName: "Magazinul meu", storeTagline: "Produse bune" },
          regional: { currency: "RON" },
          catalog: { showSalePricing: true },
          inventory: { lowStockSteps: 2, defaultLeadTimeDays: 14 },
          feed: {
            maxPriceMinor: settings.maxPriceMinor,
            cacheMinutes: settings.cacheMinutes,
            includeDigital: false,
          },
        };
        return values[group] as never;
      },
    },
    baseUrl: "https://magazin.test",
    now: () => new Date(clock),
  });
  return {
    service,
    settings,
    builds: () => builds,
    configs,
    advanceMinutes: (m: number) => {
      clock += m * 60_000;
    },
    setPrice: (p: string) => {
      price = p;
    },
  };
}

describe("FeedService: configurare din setări", () => {
  it("moneda, plafonul, afișarea reducerilor, pragurile de stoc și digitalul vin din setări; adresa din APP_URL fără «/»", async () => {
    const s = setup({ maxPriceMinor: 123_456 });
    await s.service.getFeed();
    expect(s.configs[0]).toEqual({
      baseUrl: "https://magazin.test",
      currency: "RON",
      showSalePricing: true,
      lowStockSteps: 2,
      defaultLeadTimeDays: 14,
      maxPriceMinor: 123_456,
      includeDigital: false,
    });
  });

  it("antetul canalului: numele magazinului și fraza lui din setări", async () => {
    const feed = await setup().service.getFeed();
    expect(feed.xml).toContain("<title>Magazinul meu</title>");
    expect(feed.xml).toContain("<description>Produse bune</description>");
    expect(feed.xml).toContain("<g:price>199.00 RON</g:price>");
  });
});

describe("FeedService: cache cu durata din setări (ceas injectat)", () => {
  it("în intervalul de cache nu se reconstruiește; după expirare feed-ul reflectă prețul nou", async () => {
    const s = setup({ cacheMinutes: 10 });
    const first = await s.service.getFeed();
    expect(first.xml).toContain("199.00 RON");
    s.setPrice("249.00 RON");
    s.advanceMinutes(9);
    const cached = await s.service.getFeed();
    expect(cached.xml).toContain("199.00 RON");
    expect(cached.generatedAt).toEqual(first.generatedAt);
    expect(s.builds()).toBe(1);
    s.advanceMinutes(1);
    const fresh = await s.service.getFeed();
    expect(fresh.xml).toContain("249.00 RON");
    expect(fresh.xml).not.toContain("199.00 RON");
    expect(s.builds()).toBe(2);
  });

  it("durata e a setării, nu o valoare din cod: 1 minut față de 60", async () => {
    const short = setup({ cacheMinutes: 1 });
    await short.service.getFeed();
    short.advanceMinutes(1);
    await short.service.getFeed();
    expect(short.builds()).toBe(2);
    const long = setup({ cacheMinutes: 60 });
    await long.service.getFeed();
    long.advanceMinutes(59);
    await long.service.getFeed();
    expect(long.builds()).toBe(1);
  });

  it("o setare schimbată (plafonul) se aplică imediat, fără să aștepte expirarea", async () => {
    const s = setup({ cacheMinutes: 60 });
    await s.service.getFeed();
    s.settings.maxPriceMinor = 1_000;
    await s.service.getFeed();
    expect(s.builds()).toBe(2);
    expect(s.configs[1]?.maxPriceMinor).toBe(1_000);
  });

  it("cereri simultane pe un cache gol construiesc o singură dată", async () => {
    const s = setup();
    const all = await Promise.all([s.service.getFeed(), s.service.getFeed(), s.service.getFeed()]);
    expect(s.builds()).toBe(1);
    expect(new Set(all.map((feed) => feed.xml)).size).toBe(1);
  });

  it("refresh() ocolește cache-ul", async () => {
    const s = setup({ cacheMinutes: 60 });
    await s.service.getFeed();
    s.setPrice("300.00 RON");
    const fresh = await s.service.refresh();
    expect(fresh.xml).toContain("300.00 RON");
    expect(s.builds()).toBe(2);
  });
});

describe("FeedService: numere pentru raport", () => {
  it("numărul de produse incluse și excluse și momentul generării", async () => {
    const feed = await setup().service.getFeed();
    expect(feed.includedCount).toBe(1);
    expect(feed.excludedCount).toBe(0);
    expect(feed.generatedAt.getTime()).toBe(T0);
  });
});
