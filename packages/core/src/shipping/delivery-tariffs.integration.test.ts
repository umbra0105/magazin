import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { GeoService } from "../geo/siruta-store";
import { inRolledBackTransaction, type TestTx } from "../test-utils/rollback";
import { readDeliveryTariffGap } from "./delivery-tariffs";
import { ShippingZoneService, type ZoneInput } from "./zone-service";

/**
 * Avertismentul din «Panou» (mini-faza `reparatii-proba`): fără curier activ, județele fără tarif de livrare. Zonele și
 * județele sunt globale: testul le dezactivează pe ale bazei și își creează județele lui, în tranzacție anulată.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const counties = async (tx: TestTx) => {
  await tx.sirutaUnit.updateMany({ data: { isActive: false } });
  await tx.shippingZone.updateMany({ data: { isActive: false } });
  for (const countyCode of [96, 97]) {
    await tx.sirutaUnit.create({
      data: {
        code: 940_000 + countyCode,
        countyCode,
        name: `JUDEȚUL ${countyCode}`,
        parentCode: null,
        tip: 40,
        level: 1,
        sourceVersion: "t",
      },
    });
  }
};

const zone = (countyCodes: number[], isActive = true): ZoneInput => ({
  name: `Zona ${countyCodes.join(" ")}`,
  isActive: true,
  countyCodes,
  method: {
    name: `Curier ${countyCodes.join(" ")}`,
    carrier: null,
    type: "flat",
    priceMinor: 2000,
    includedKg: 0,
    perExtraKgMinor: 0,
    freeAboveMinor: null,
    codFeeMinor: 0,
    estimatedDays: null,
    isActive,
  },
});

const gap = (tx: TestTx, carrierActive = false) =>
  readDeliveryTariffGap(tx, {
    carrierActive,
    counties: () => new GeoService(tx).counties(),
  });

describe("tarifele de livrare care lipsesc", () => {
  it("fără curier și fără zone: lipsesc toate", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await counties(tx);
      expect(await gap(tx)).toEqual({ kind: "all", uncovered: 2, total: 2 });
    });
  });

  it("o zonă cu metoda oprită nu acoperă nimic", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await counties(tx);
      await new ShippingZoneService(tx).save(zone([96, 97], false));
      expect(await gap(tx)).toEqual({ kind: "all", uncovered: 2, total: 2 });
    });
  });

  it("o parte din județe fără tarif: se numără", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await counties(tx);
      await new ShippingZoneService(tx).save(zone([96]));
      expect(await gap(tx)).toEqual({ kind: "partial", uncovered: 1, total: 2 });
    });
  });

  it("toate județele au tarif, sau există un curier activ: nimic de spus", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      await counties(tx);
      expect(await gap(tx, true)).toBeNull();
      await new ShippingZoneService(tx).save(zone([96, 97]));
      expect(await gap(tx)).toBeNull();
    });
  });
});
