import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { CarrierRuntime } from "../shipping/carrier-runtime";
import { NOW, codeOf, harness, type Harness } from "../test-utils/checkout-fixtures";

/**
 * Fără curier activ și fără tarife pe zone (mini-faza `reparatii-proba`), pe Postgres real: nu există ofertă de livrare, iar
 * serverul refuză comanda, orice cod de ofertă ar trimite clientul. Cu tarife pe zonă, comanda se plasează cu prețul lor.
 */
const db = getDb();
afterAll(() => db.$disconnect());

/** Furnizorul de tarife al unei instalări reale fără curier activ. */
const installed = () =>
  new CarrierRuntime({
    source: { activeCarrier: async () => null, getCarrier: async () => null },
    readCacheSeconds: async () => 0,
  }).rateProvider();

const destinationOf = (h: Harness) => ({
  countyCode: h.geo.countyCode,
  localityCode: h.geo.localityCode,
  postalCode: "123456",
});

describe("comandă fără tarife de livrare", () => {
  it.each([
    ["cu ridicare personală", true, ["pickup"]],
    ["fără ridicare personală", false, []],
  ])(
    "%s: nicio ofertă de livrare, iar plasarea cu livrare e refuzată pe server, fără comandă și fără stoc luat",
    async (_label, pickupEnabled, kinds) => {
      await harness(
        async (h) => {
          await h.tx.shippingZone.updateMany({ data: { isActive: false } });
          const item = await h.product({ price: 10_000 });
          const owner = await h.fill([{ variantId: item.variantId }]);
          const preview = await h.checkout.preview({ owner, destination: destinationOf(h) });
          expect(preview.shipping?.offers.map((offer) => offer.kind)).toEqual(kinds);
          expect(preview.totals).toBeNull();

          const before = await h.tx.order.count();
          for (const shippingOfferCode of ["demo:courier", "demo:last-resort", "fallback:orice"]) {
            const input = await h.input(owner, { shippingOfferCode, expectedTotalMinor: 12_500 });
            expect(await codeOf(h.checkout.place(owner, input))).toBe("ORDER_SHIPPING_UNAVAILABLE");
          }
          expect(await h.tx.order.count()).toBe(before);
          expect(await h.tx.stockCommitment.count({ where: { variantId: item.variantId } })).toBe(
            0,
          );
        },
        { provider: installed(), shipping: { pickupEnabled } },
      );
    },
  );

  it("ridicarea personală merge și fără niciun tarif de livrare", async () => {
    await harness(
      async (h) => {
        await h.tx.shippingZone.updateMany({ data: { isActive: false } });
        const item = await h.product({ price: 10_000 });
        const owner = await h.fill([{ variantId: item.variantId }]);
        const input = await h.input(owner, { shippingOfferCode: "pickup" });
        const result = await h.checkout.place(owner, input);
        const order = await h.tx.order.findUniqueOrThrow({ where: { id: result.orderId } });
        expect(order.shippingMinor).toBe(0);
      },
      { provider: installed() },
    );
  });

  it("cu tarif pe zona județului: comanda se plasează cu tariful magazinului", async () => {
    await harness(
      async (h) => {
        await h.tx.shippingZone.updateMany({ data: { isActive: false } });
        await h.tx.shippingZone.create({
          data: {
            name: `Zona ${NOW.getTime()}`,
            isActive: true,
            countyCodes: [h.geo.countyCode],
            methods: {
              create: {
                code: "zona-proba",
                name: "Curier de probă",
                type: "flat",
                priceMinor: 2_200,
              },
            },
          },
        });
        const item = await h.product({ price: 10_000 });
        const owner = await h.fill([{ variantId: item.variantId }]);
        const input = await h.input(owner, { shippingOfferCode: "fallback:zona-proba" });
        const result = await h.checkout.place(owner, input);
        const order = await h.tx.order.findUniqueOrThrow({ where: { id: result.orderId } });
        expect(order.shippingMinor).toBe(2_200);
        expect(order.totalMinor).toBe(12_200);
      },
      { provider: installed() },
    );
  });
});
