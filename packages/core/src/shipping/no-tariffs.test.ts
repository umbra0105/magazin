/**
 * Livrarea fără tarife reale (mini-faza `reparatii-proba`): într-o instalare reală nu apare nicio ofertă DEMO. Fără curier activ
 * (sau când curierul nu răspunde) se folosesc tarifele pe zone; fără ele nu există nicio ofertă de livrare.
 */
import { describe, expect, it } from "vitest";
import { CarrierRuntime, type CarrierSource } from "./carrier-runtime";
import { isDemoShippingAllowed } from "./demo-guard";
import type { FallbackZone } from "./fallback-tariffs";
import { DEFAULT_PALLET_SETTINGS } from "./pallet";
import {
  ShippingService,
  type ShippingQuoteInput,
  type ShippingRuntimeSettings,
} from "./shipping-service";

const noCarrier: CarrierSource = { activeCarrier: async () => null, getCarrier: async () => null };
const brokenCarrier: CarrierSource = {
  activeCarrier: async () => ({ code: "wootpro", mode: "test" }),
  getCarrier: async () => null,
};

const zones: FallbackZone[] = [
  {
    id: "z",
    name: "Zona de probă",
    isActive: true,
    countyCodes: [10],
    methods: [
      {
        id: "m",
        code: "zona-proba",
        name: "Curier de probă",
        carrier: null,
        type: "flat",
        priceMinor: 2200,
        rules: {},
        freeAboveMinor: null,
        codFeeMinor: 400,
        estimatedDays: 3,
        isActive: true,
      },
    ],
  },
];

const settings: ShippingRuntimeSettings = {
  freeShippingThresholdMinor: null,
  freeShippingClasses: ["standard"],
  pickupEnabled: false,
  pickupAddress: null,
  easyboxEnabled: false,
  quoteTimeoutMs: 1000,
  pallet: DEFAULT_PALLET_SETTINGS,
};

function service(
  source: CarrierSource,
  over: { demoRates?: boolean; zones?: FallbackZone[] } = {},
) {
  const runtime = new CarrierRuntime({
    source,
    readCacheSeconds: async () => 0,
    ...(over.demoRates === undefined ? {} : { demoRates: over.demoRates }),
  });
  return new ShippingService({
    provider: runtime.rateProvider(),
    store: { zones: async () => over.zones ?? zones, excludedProductIds: async () => [] },
    readSettings: async () => settings,
  });
}

const input = (county = 10): ShippingQuoteInput => ({
  parcels: [
    {
      variantId: "v1",
      sku: "SKU-1",
      lengthMm: 100,
      widthMm: 100,
      heightMm: 100,
      realGrams: 2000,
      volumetricGrams: 200,
      chargeableGrams: 2000,
      volumeCm3: 1000,
      wholeUnits: 1,
      shippingClass: "standard",
      incomplete: false,
    },
  ],
  lines: [{ productId: "p1", shippingClass: "standard" }],
  subtotalMinor: 10_000,
  destination: {
    county: { code: county, name: "Județ" },
    locality: { code: 1, name: "Localitate" },
    postalCode: "100000",
  },
});

describe("instalare reală (fără comutatorul DEMO)", () => {
  it("fără curier activ, cu tarife pe zone: tarifele magazinului, nu cele DEMO", async () => {
    const quote = await service(noCarrier).quote(input());
    expect(quote.offers.map((o) => [o.code, o.priceMinor, o.demo])).toEqual([
      ["fallback:zona-proba", 2200, false],
    ]);
    // tarifele pe zone sunt tarifele magazinului, nu o rezervă pentru un curier care n-a răspuns
    expect(quote.fallbackUsed).toBe(false);
  });

  it("fără curier activ și fără tarife: nicio ofertă (nici DEMO, nici paletizat)", async () => {
    for (const over of [{ zones: [] }, {}]) {
      const quote = await service(noCarrier, over).quote(input(99));
      expect(quote.offers).toEqual([]);
      expect(quote.transport.mode).toBe("courier");
    }
  });

  it("curier activ care nu se poate folosi: tarifele pe zone, anunțate ca rezervă", async () => {
    const quote = await service(brokenCarrier).quote(input());
    expect(quote.offers.map((o) => o.code)).toEqual(["fallback:zona-proba"]);
    expect(quote.fallbackUsed).toBe(true);
  });

  it("curier care nu se poate folosi și fără tarife: nicio ofertă", async () => {
    const quote = await service(brokenCarrier, { zones: [] }).quote(input());
    expect(quote.offers).toEqual([]);
  });
});

describe("dezvoltare și teste (cu comutatorul DEMO)", () => {
  it("fără curier activ: tarifele DEMO, marcate", async () => {
    const quote = await service(noCarrier, { demoRates: true, zones: [] }).quote(input());
    expect(quote.offers.length).toBeGreaterThan(0);
    expect(quote.offers.every((o) => o.demo)).toBe(true);
  });
});

describe("comutatorul DEMO al livrării", () => {
  it.each([
    [{}, false],
    [{ NODE_ENV: "development" }, false],
    [{ E2E_HARNESS: "1" }, false],
    [{ ECOM_DEMO_PAYMENTS: "1", NODE_ENV: "development" }, false],
    [{ ECOM_DEMO_SHIPPING: "0", NODE_ENV: "development" }, false],
    [{ ECOM_DEMO_SHIPPING: "true", NODE_ENV: "development" }, false],
    [{ ECOM_DEMO_SHIPPING: "1", NODE_ENV: "production" }, false],
    [{ ECOM_DEMO_SHIPPING: "1", NODE_ENV: "development" }, true],
    [{ ECOM_DEMO_SHIPPING: "1", NODE_ENV: "test" }, true],
    // build de producție rulat de suita E2E
    [{ ECOM_DEMO_SHIPPING: "1", NODE_ENV: "production", E2E_HARNESS: "1" }, true],
  ])("%j → %s", (env, allowed) => {
    expect(isDemoShippingAllowed(env)).toBe(allowed);
  });
});
