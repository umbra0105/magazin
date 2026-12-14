import { describe, expect, it, vi } from "vitest";
import type { ShippingCarrier } from "@ecom/shared";

/**
 * Curierul și serviciul de transport în copii separate ale claselor (ca în build-ul de producție, unde pagina și acțiunea au
 * fiecare copia ei, iar curierii în execuție se țin pe proces și îi creează oricare). O eroare aruncată de o copie trebuie
 * recunoscută de cealaltă după codul ei stabil: altfel un refuz al curierului ar oferi un transport DEMO de 30,00 lei în locul
 * celui paletizat de 350,00 lei, iar o cădere a curierului n-ar mai deschide întrerupătorul.
 */

/** O copie proaspătă a modulelor (un «strat»). */
async function layer() {
  vi.resetModules();
  const [shared, runtime, service, guard, pallet] = await Promise.all([
    import("@ecom/shared"),
    import("./carrier-runtime"),
    import("./shipping-service"),
    import("./carrier-guard"),
    import("./pallet"),
  ]);
  return { shared, runtime, service, guard, pallet };
}
type Layer = Awaited<ReturnType<typeof layer>>;

/** Un curier care aruncă eroarea dată, cu clasa stratului `from`. */
const carrierThrowing = (from: Layer, code: string) =>
  ({
    code: "wootpro",
    label: "Curier de probă",
    quote: async () => {
      throw new from.shared.IntegrationError(code, "probă");
    },
  }) as unknown as ShippingCarrier;

/** Curierii în execuție ai stratului `runtimeFrom`, cu erorile curierului din stratul `errorFrom`. */
const runtimeOf = (runtimeFrom: Layer, errorFrom: Layer, code: string) =>
  new runtimeFrom.runtime.CarrierRuntime({
    source: {
      activeCarrier: async () => ({ code: "wootpro", mode: "test" }),
      getCarrier: async () => carrierThrowing(errorFrom, code),
    },
    readCacheSeconds: async () => 0,
  });

/** Serviciul stratului `from`, peste furnizorul de tarife dat: setările implicite de paletizare, fără zone de rezervă. */
async function offers(from: Layer, runtime: ReturnType<typeof runtimeOf>) {
  const service = new from.service.ShippingService({
    provider: runtime.rateProvider(),
    store: { zones: async () => [], excludedProductIds: async () => [] },
    readSettings: async () => ({
      freeShippingThresholdMinor: null,
      freeShippingClasses: [],
      pickupEnabled: false,
      pickupAddress: null,
      easyboxEnabled: false,
      quoteTimeoutMs: 1000,
      pallet: from.pallet.DEFAULT_PALLET_SETTINGS,
    }),
  });
  const quote = await service.quote({
    parcels: [
      {
        variantId: "v",
        sku: "S",
        shippingClass: "standard",
        realGrams: 40_000,
        volumetricGrams: 0,
        chargeableGrams: 40_000,
        volumeCm3: 100_000,
        wholeUnits: 1,
        lengthMm: null,
        widthMm: null,
        heightMm: null,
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
  });
  return {
    offers: quote.offers.map((offer) => `${offer.kind} ${offer.priceMinor}`),
    mode: quote.transport.mode,
  };
}

const PALLET_ONLY = { offers: ["pallet 35000"], mode: "refused" };

// modulele se încarcă de mai multe ori: durează mai mult decât un test obișnuit
describe("transportul cu clasele din copii diferite", { timeout: 60_000 }, () => {
  it("cele două straturi au într-adevăr clase diferite", async () => {
    const one = await layer();
    const two = await layer();
    expect(two.shared.IntegrationError).not.toBe(one.shared.IntegrationError);
    expect(two.service.ShippingService).not.toBe(one.service.ShippingService);
  });

  it("curierii în execuție din stratul 1, serviciul din stratul 2: refuzul cere paletizat (350,00 lei), nu curier DEMO", async () => {
    const one = await layer();
    const runtime = runtimeOf(one, one, "SHIPPING_REFUSED");
    const two = await layer();
    expect(await offers(two, runtime)).toEqual(PALLET_ONLY);
  });

  it("eroarea curierului din stratul 1, curierii în execuție și serviciul din stratul 2: tot paletizat", async () => {
    const one = await layer();
    const two = await layer();
    expect(await offers(two, runtimeOf(two, one, "SHIPPING_REFUSED"))).toEqual(PALLET_ONLY);
  });

  it.each([
    "SHIPPING_PROVIDER_TIMEOUT",
    "SHIPPING_PROVIDER_UNREACHABLE",
    "SHIPPING_AUTH_FAILED",
    "SHIPPING_BAD_RESPONSE",
  ])("întrerupătorul numără căderea «%s» aruncată de altă copie și se deschide", async (code) => {
    const one = await layer();
    const two = await layer();
    const breaker = new two.guard.CircuitBreaker({ threshold: 3, openMs: 60_000 });
    const carrier = new two.guard.GuardedCarrier(carrierThrowing(one, code), breaker);
    const call = () => carrier.quote({} as never);
    for (let i = 0; i < 3; i += 1) await expect(call()).rejects.toMatchObject({ code });
    expect(breaker.isOpen()).toBe(true);
    await expect(call()).rejects.toMatchObject({ code: "SHIPPING_CIRCUIT_OPEN" });
  });

  it("un refuz aruncat de altă copie nu deschide întrerupătorul (curierul e în picioare)", async () => {
    const one = await layer();
    const two = await layer();
    const breaker = new two.guard.CircuitBreaker({ threshold: 3, openMs: 60_000 });
    const carrier = new two.guard.GuardedCarrier(carrierThrowing(one, "SHIPPING_REFUSED"), breaker);
    for (let i = 0; i < 5; i += 1) {
      await expect(carrier.quote({} as never)).rejects.toMatchObject({ code: "SHIPPING_REFUSED" });
    }
    expect(breaker.isOpen()).toBe(false);
  });
});
