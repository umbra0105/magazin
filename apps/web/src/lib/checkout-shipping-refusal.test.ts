import { afterAll, describe, expect, it, vi } from "vitest";

/**
 * Refuzul curierului la finalizarea comenzii, cu pagina și acțiunea în copii separate ale claselor (ca în build-ul de
 * producție). Serviciul de transport și curierii în execuție se țin pe proces: dacă serviciul de transport n-ar mai fi ținut
 * așa, o copie ar primi refuzul cu clasa celeilalte, nu l-ar mai recunoaște și ar oferi un transport DEMO de 30,00 lei în
 * locul celui paletizat de 350,00 lei.
 */
const SETTINGS: Record<string, unknown> = {
  checkout: { freeShippingThreshold: 0, freeShippingClasses: [] },
  shipping: {
    pickupEnabled: false,
    easyboxEnabled: false,
    quoteTimeoutMs: 1000,
    rateCacheSeconds: 0,
    carrier: "demo",
    palletPriceMinor: 35_000,
    palletSwitchThresholdMinor: 40_000,
    palletMaxWeightGrams: 600_000,
    palletMaxVolumeCm3: 1_200_000,
  },
  company: { address: { street: "", city: "", county: "", postalCode: "", country: "RO" } },
};

vi.mock("./services", () => ({
  getSettings: () => ({ getGroup: async (group: string) => SETTINGS[group] }),
  getCounterStore: () => ({}),
}));
vi.mock("@ecom/db", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  // fără zone de rezervă și fără produse excluse: răspunsul la refuz rămâne doar transportul paletizat
  getDb: () => ({
    shippingZone: { findMany: async () => [] },
    freeShippingExclusion: { findMany: async () => [] },
  }),
}));

const globals = globalThis as unknown as Record<string, unknown>;
const KEYS = ["__ecomShipping", "__ecomCheckout", "__ecomCarrierRuntime"];

/** O copie proaspătă a modulelor (un «strat»): aceleași chei globale, alte clase. */
async function layer() {
  vi.resetModules();
  const [core, shared, checkout] = await Promise.all([
    import("@ecom/core"),
    import("@ecom/shared"),
    import("./checkout"),
  ]);
  return { core, shared, checkout };
}

const request = {
  parcels: [
    {
      shippingClass: "standard" as const,
      chargeableGrams: 40_000,
      realGrams: 40_000,
      volumeCm3: 100_000,
      wholeUnits: 1,
      incomplete: false,
    },
  ],
  lines: [],
  subtotalMinor: 10_000,
  destination: {
    county: { code: 1, name: "Alba" },
    locality: { code: 1, name: "Alba Iulia" },
    postalCode: "510005",
  },
};

// modulele se încarcă de două ori: durează mai mult decât un test obișnuit
describe(
  "curierul refuză un colet de 40 kg, cu pagina și acțiunea în copii separate",
  { timeout: 60_000 },
  () => {
    afterAll(() => {
      for (const key of KEYS) delete globals[key];
    });

    it("amândouă copiile oferă transportul paletizat (350,00 lei), nu un curier DEMO de 30,00 lei", async () => {
      for (const key of KEYS) delete globals[key];
      const page = await layer();
      globals["__ecomCarrierRuntime"] = new page.core.CarrierRuntime({
        source: {
          activeCarrier: async () => ({ code: "demo" as const, mode: "test" as const }),
          getCarrier: async () =>
            ({
              code: "demo",
              label: "probă",
              quote: async () => {
                throw new page.shared.IntegrationError("SHIPPING_REFUSED", "colet refuzat");
              },
            }) as never,
        },
        readCacheSeconds: async () => 0,
      });
      const offered = async (from: Awaited<ReturnType<typeof layer>>) => {
        const quote = await from.checkout.getShippingService().quote(request as never);
        return quote.offers.map((offer) => `${offer.kind} ${offer.priceMinor}`);
      };
      // pagina creează serviciul
      expect(await offered(page)).toEqual(["pallet 35000"]);
      const action = await layer();
      expect(action.core.ShippingService).not.toBe(page.core.ShippingService);
      expect(await offered(action)).toEqual(["pallet 35000"]);
    });
  },
);
