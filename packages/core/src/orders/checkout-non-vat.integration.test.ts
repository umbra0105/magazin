import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { readStandardRateBps } from "../invoicing/invoice-settings";
import { storeVatPercent } from "../settings/vat-payer";
import { createUser } from "../test-utils/digital-fixtures";
import { inRolledBackTransaction } from "../test-utils/rollback";
import { harness, orderOf, type Harness } from "../test-utils/checkout-fixtures";

/**
 * Firma neplătitoare de TVA (`company.isVatPayer` oprit): prețurile afișate și încasate rămân ACELEAȘI, TVA = 0 pe comandă, pe
 * linii, pe transport și pe taxa de ramburs; la prețul de partener nu se mai adaugă TVA peste prețul de achiziție.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const rate = (isVatPayer: boolean) => storeVatPercent({ standardRate: 21 }, { isVatPayer });

const placed = (isVatPayer: boolean, partner = false) =>
  harness(
    async (h: Harness) => {
      const item = await h.product({ price: 19_900 });
      if (partner) {
        await h.tx.productVariant.update({
          where: { id: item.variantId },
          data: { costPrice: 10_000 },
        });
        const group = await h.tx.customerGroup.create({
          data: {
            name: "Partener de test",
            slug: "partener-test-tva",
            pricingType: "cost_plus",
            markupBps: 1200,
          },
        });
        const user = await createUser(h.tx, true);
        await h.tx.user.update({ where: { id: user.id }, data: { customerGroupId: group.id } });
        const userOwner = { kind: "user" as const, userId: user.id };
        await h.cart.add(userOwner, { variantId: item.variantId, quantity: "minimum" });
        const result = await h.checkout.place(userOwner, await h.input(userOwner));
        return orderOf(h.tx, result.orderId);
      }
      const owner = await h.fill([{ variantId: item.variantId }]);
      const view = await h.cart.view(owner);
      expect(view.vatExempt).toBe(isVatPayer ? undefined : true);
      const result = await h.checkout.place(owner, await h.input(owner));
      return orderOf(h.tx, result.orderId);
    },
    {
      settings: { taxStandardRate: rate(isVatPayer) },
      cart: { taxStandardRate: rate(isVatPayer) },
    },
  );

describe("comandă la o firmă neplătitoare de TVA", () => {
  it("aceleași sume de plată ca la o firmă plătitoare, cu TVA 0 peste tot", async () => {
    const payer = await placed(true);
    const exempt = await placed(false);
    for (const key of ["subtotalMinor", "shippingMinor", "codFeeMinor", "totalMinor"] as const) {
      expect(exempt[key], key).toBe(payer[key]);
    }
    expect(payer.taxMinor).toBeGreaterThan(0);
    expect(payer.taxRateBps).toBe(2100);
    expect(exempt).toMatchObject({
      taxMinor: 0,
      taxRateBps: 0,
      shippingTaxMinor: 0,
      codFeeTaxMinor: 0,
    });
    for (const line of exempt.lines) {
      expect(line).toMatchObject({ taxMinor: 0, taxRateBps: 0, netMinor: line.lineTotalMinor });
    }
  });

  it("partenerul: prețul de achiziție (suma plătită) plus adaosul, fără TVA adăugat", async () => {
    // 100,00 lei × 1,12 = 112,00 lei; la firma plătitoare 100,00 × 1,12 × 1,21 = 135,52 lei
    expect((await placed(true, true)).subtotalMinor).toBe(13_552);
    expect((await placed(false, true)).subtotalMinor).toBe(11_200);
  });

  it("cota citită pentru documente și rapoarte e 0 la neplătitor", async () => {
    await inRolledBackTransaction(db, async (tx) => {
      const set = (key: string, group: string, value: unknown) =>
        tx.setting.upsert({
          where: { key },
          create: { key, group, value: value as never },
          update: { value: value as never },
        });
      await set("tax.standardRate", "tax", 21);
      await set("company.isVatPayer", "company", true);
      expect(await readStandardRateBps(tx)).toBe(2100);
      await set("company.isVatPayer", "company", false);
      expect(await readStandardRateBps(tx)).toBe(0);
    });
  });
});
