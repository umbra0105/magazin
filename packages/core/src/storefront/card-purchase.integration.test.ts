import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { getDb } from "@ecom/db";
import { LocalStorageDriver, deriveSigningKey } from "@ecom/integrations";
import type { CartOwner } from "../cart/cart-service";
import { NOW, harness, type Harness } from "../test-utils/checkout-fixtures";
import { createUser } from "../test-utils/digital-fixtures";
import { VOUCHER_TEXTS, enableVouchers } from "../test-utils/voucher-fixtures";
import { activateVoucherProduct } from "../vouchers/voucher-product";
import { cardPurchaseAction } from "./card-purchase";
import { CatalogReader, type CatalogSettings } from "./catalog-reader";

/**
 * Butonul de pe card (mini-faza `card-adauga-in-cos`) pe Postgres real, în tranzacție anulată, fără date de seed: ce spune
 * cititorul de catalog despre fiecare produs și PARITATEA cu pagina produsului. Butonul de pe card trimite doar varianta (serverul
 * pune cantitatea minimă); pagina trimite varianta ei implicită și `pas × minim`. Cele două coșuri trebuie să iasă identice:
 * aceeași variantă, aceeași cantitate, același preț, și pentru clientul cu grup.
 */
const db = getDb();
afterAll(() => db.$disconnect());

const storage = new LocalStorageDriver({
  rootDir: "unused-in-test",
  appUrl: "https://magazin.test",
  signingKey: deriveSigningKey(Buffer.alloc(32, 9).toString("base64")),
});
const SETTINGS: CatalogSettings = {
  showSalePricing: false,
  productsPerPage: 100,
  lowStockSteps: 2,
  defaultLeadTimeDays: 14,
};
const DAY = 86_400_000;
const COST_SENTINEL = 987_651;
const uid = (): string => randomUUID().slice(0, 8);

const readerOf = (h: Harness) => new CatalogReader({ db: h.tx, storage, now: () => NOW });

async function listedOf(h: Harness, productId: string, settings = SETTINGS) {
  const [listed] = await readerOf(h).listedByIds([productId], settings);
  if (!listed) throw new Error("produsul nu e în listă");
  return listed;
}

/** Ce trimite pagina produsului: varianta preselectată și cantitatea de pornire a selectorului (`page.tsx` + `PurchasePanel`). */
async function productPageRequest(h: Harness, slug: string, settings: CatalogSettings) {
  const page = await readerOf(h).getProduct(slug, settings);
  if (!page) throw new Error("produsul nu are pagină");
  const variant = page.variants.find((v) => v.isDefault) ?? page.variants[0]!;
  const ticks = BigInt(variant.sale.stepTicks) * BigInt(variant.sale.minSteps ?? 1);
  return { variantId: variant.id, ticks };
}

async function buyer(
  h: Harness,
  group: { pricingType: "discount" | "cost_plus"; discountBps?: number; markupBps?: number } | null,
): Promise<CartOwner> {
  if (!group) return { kind: "guest", token: null };
  const user = await createUser(h.tx, true);
  const created = await h.tx.customerGroup.create({
    data: {
      name: `Grup ${uid()}`,
      slug: `g-${uid()}`,
      pricingType: group.pricingType,
      discountBps: group.discountBps ?? null,
      markupBps: group.markupBps ?? null,
    },
  });
  await h.tx.user.update({ where: { id: user.id }, data: { customerGroupId: created.id } });
  return { kind: "user", userId: user.id };
}

async function addedLine(h: Harness, owner: CartOwner, variantId: string, quantity: bigint | null) {
  const mutation = await h.cart.add(owner, {
    variantId,
    quantity: quantity === null ? "minimum" : (quantity as never),
  });
  const effective: CartOwner = mutation.newToken
    ? { kind: "guest", token: mutation.newToken }
    : owner;
  const view = await h.cart.view(effective);
  expect(view.lines).toHaveLength(1);
  return { line: view.lines[0]!, totals: view.totals, owner: effective };
}

interface ParityCase {
  name: string;
  make: (h: Harness) => Promise<{ productId: string }>;
  group?: Parameters<typeof buyer>[1];
  sale?: boolean;
  expectedTicks: bigint;
  expectedTotalMinor: number;
}

const CASES: ParityCase[] = [
  {
    name: "produs la bucată, 199,00",
    make: (h) => h.product({ price: 19_900 }),
    expectedTicks: 10_000n,
    expectedTotalMinor: 19_900,
  },
  {
    // 123,45 lei / mp × 3 cutii × 2,03 mp = 751,8105 → 751,81
    name: "pas de 2,03 și minim 3 pași",
    make: (h) => h.product({ price: 12_345, step: "2.03", minSteps: 3 }),
    expectedTicks: 60_900n,
    expectedTotalMinor: 75_181,
  },
  {
    // preț pe pas: 120,00 lei / sac, minim 2 saci = 240,00
    name: "preț pe pas, minim 2",
    make: async (h) => {
      const made = await h.product({ price: 12_000, step: "25", minSteps: 2, physical: "1000" });
      await h.tx.product.update({ where: { id: made.productId }, data: { priceBasis: "step" } });
      return made;
    },
    expectedTicks: 500_000n,
    expectedTotalMinor: 24_000,
  },
  {
    name: "produs digital simplu",
    make: (h) => h.product({ price: 9_900, type: "digital", manageStock: false }),
    expectedTicks: 10_000n,
    expectedTotalMinor: 9_900,
  },
  {
    name: "produs «La comandă»",
    make: (h) => h.product({ price: 5_000, manageStock: false, stockStatus: "onbackorder" }),
    expectedTicks: 10_000n,
    expectedTotalMinor: 5_000,
  },
  {
    name: "stoc limitat (2 bucăți)",
    make: (h) => h.product({ price: 7_000, physical: "2" }),
    expectedTicks: 10_000n,
    expectedTotalMinor: 7_000,
  },
  {
    // 100,00 × 1,12 × 1,21 = 135,52
    name: "client Partener (adaos 12% peste costul 100,00)",
    make: async (h) => {
      const made = await h.product({ price: 19_900 });
      await h.tx.productVariant.update({
        where: { id: made.variantId },
        data: { costPrice: 10_000 },
      });
      return made;
    },
    group: { pricingType: "cost_plus", markupBps: 1200 },
    expectedTicks: 10_000n,
    expectedTotalMinor: 13_552,
  },
  {
    // promoția 150,00 e mai mică decât 199,00 − 5% = 189,05
    name: "client cu discount de 5% pe un produs la promoție",
    make: async (h) => {
      const made = await h.product({ price: 19_900 });
      await h.tx.productVariant.update({
        where: { id: made.variantId },
        data: {
          salePrice: 15_000,
          saleStartsAt: new Date(NOW.getTime() - DAY),
          saleEndsAt: new Date(NOW.getTime() + DAY),
        },
      });
      return made;
    },
    group: { pricingType: "discount", discountBps: 500 },
    sale: true,
    expectedTicks: 10_000n,
    expectedTotalMinor: 15_000,
  },
];

describe("butonul de pe card pune în coș EXACT ce pune pagina produsului", () => {
  it.each(CASES)("$name", async (testCase) => {
    await harness(
      async (h) => {
        const settings = { ...SETTINGS, showSalePricing: testCase.sale === true };
        const { productId } = await testCase.make(h);
        const listed = await listedOf(h, productId, settings);
        const action = cardPurchaseAction(listed);
        if (action.kind !== "add") throw new Error(`se aștepta «add», nu «${action.kind}»`);

        const page = await productPageRequest(h, listed.slug, settings);
        expect(action.variantId).toBe(page.variantId);
        expect(page.ticks).toBe(testCase.expectedTicks);

        const fromCard = await addedLine(
          h,
          await buyer(h, testCase.group ?? null),
          action.variantId,
          null,
        );
        const fromPage = await addedLine(
          h,
          await buyer(h, testCase.group ?? null),
          page.variantId,
          page.ticks,
        );
        expect(fromCard.line.quantityTicks).toBe(testCase.expectedTicks.toString());
        expect(fromCard.line.pricing?.totalMinor).toBe(testCase.expectedTotalMinor);
        expect(fromCard.line).toEqual(fromPage.line);
        expect(fromCard.totals).toEqual(fromPage.totals);
        expect(fromCard.line.issues).toEqual([]);
      },
      { cart: { showSalePricing: testCase.sale === true } },
    );
  });

  it("al doilea clic pe card adaugă încă o dată minimul (3 cutii + 3 cutii)", async () => {
    await harness(async (h) => {
      const made = await h.product({ price: 12_345, step: "2.03", minSteps: 3 });
      const listed = await listedOf(h, made.productId);
      const action = cardPurchaseAction(listed);
      if (action.kind !== "add") throw new Error("se aștepta «add»");
      const first = await addedLine(h, await buyer(h, null), action.variantId, null);
      const second = await addedLine(h, first.owner, action.variantId, null);
      expect(second.line.quantityTicks).toBe("121800");
    });
  });

  it("serverul hotărăște și când lista e în urmă: stocul dispărut e refuzat, produsul digital rămâne o singură bucată", async () => {
    await harness(async (h) => {
      const gone = await h.product({ price: 1_000, manageStock: false });
      const stale = cardPurchaseAction(await listedOf(h, gone.productId));
      if (stale.kind !== "add") throw new Error("se aștepta «add»");
      await h.tx.product.update({
        where: { id: gone.productId },
        data: { stockStatus: "outofstock" },
      });
      await expect(
        h.cart.add(
          { kind: "guest", token: null },
          { variantId: stale.variantId, quantity: "minimum" },
        ),
      ).rejects.toMatchObject({ code: "CART_UNAVAILABLE" });

      const digital = await h.product({
        price: 9_900,
        type: "digital",
        manageStock: false,
      });
      const action = cardPurchaseAction(await listedOf(h, digital.productId));
      if (action.kind !== "add") throw new Error("se aștepta «add»");
      const first = await addedLine(h, await buyer(h, null), action.variantId, null);
      await expect(
        h.cart.add(first.owner, { variantId: action.variantId, quantity: "minimum" }),
      ).rejects.toMatchObject({ code: "CART_DIGITAL_SINGLE" });
    });
  });
});

describe("ce primește fiecare produs din liste", () => {
  it("mai multe variante → «choose»; epuizat sau sub minim → fără buton", async () => {
    await harness(async (h) => {
      const variable = await h.product({
        price: 1_000,
        variants: [{ physical: "5" }, { physical: "5" }],
      });
      const soldOut = await h.product({ price: 1_000, physical: "0" });
      const belowMinimum = await h.product({ price: 1_000, physical: "2", minSteps: 3 });
      const listed = await readerOf(h).listedByIds(
        [variable.productId, soldOut.productId, belowMinimum.productId],
        SETTINGS,
      );
      expect(listed.map((p) => cardPurchaseAction(p).kind)).toEqual(["choose", "none", "none"]);
    });
  });

  it("voucherul cadou: «choose» cu trei valori și cu una singură, din listă și din produsele asociate", async () => {
    await harness(async (h) => {
      await enableVouchers(h.tx);
      const { productId } = await activateVoucherProduct(h.tx, VOUCHER_TEXTS);
      const many = await listedOf(h, productId);
      expect(many).toMatchObject({ variantId: null, purchaseInput: "details" });
      expect(cardPurchaseAction(many)).toEqual({ kind: "choose" });

      // o singură variantă rămasă: pagina tot cere destinatarul, deci niciun buton orb
      const [kept, ...rest] = await h.tx.productVariant.findMany({
        where: { productId },
        orderBy: { position: "asc" },
        select: { id: true },
      });
      await h.tx.variantOptionValue.deleteMany({
        where: { variantId: { in: rest.map((v) => v.id) } },
      });
      await h.tx.productVariant.deleteMany({ where: { id: { in: rest.map((v) => v.id) } } });
      const one = await listedOf(h, productId);
      expect(one).toMatchObject({ variantId: kept!.id, purchaseInput: "details" });
      expect(cardPurchaseAction(one)).toEqual({ kind: "choose" });
    });
  });

  it.each([
    ["funcția oprită", {}, false],
    ["taxMode gol", { taxMode: null }, true],
    ["nicio valoare a lui în setări", { denominations: [77_700] }, true],
  ])("voucherul care nu se poate vinde (%s) → fără buton", async (_name, overrides, featureOn) => {
    await harness(async (h) => {
      await enableVouchers(h.tx);
      const { productId } = await activateVoucherProduct(h.tx, VOUCHER_TEXTS);
      await enableVouchers(h.tx, overrides, featureOn);
      const listed = await listedOf(h, productId);
      expect(listed.purchaseInput).toBe("closed");
      expect(cardPurchaseAction(listed)).toEqual({ kind: "none" });
    });
  });

  it("datele listei nu depind de client și nu duc niciun câmp de cost sau de grup", async () => {
    await harness(async (h) => {
      const made = await h.product({ price: 19_900 });
      await h.tx.productVariant.update({
        where: { id: made.variantId },
        data: { costPrice: COST_SENTINEL, costPriceDate: NOW },
      });
      const before = await listedOf(h, made.productId);
      // un partener cu coș: lista (cea care intră în cache) rămâne identică, cu prețul public
      const partner = await buyer(h, { pricingType: "cost_plus", markupBps: 1200 });
      await h.cart.add(partner, { variantId: made.variantId, quantity: "minimum" });
      const after = await listedOf(h, made.productId);
      expect(after).toEqual(before);
      expect(after.price).toEqual({ amount: 19_900, compareAt: null, isRange: false });
      const serialized = JSON.stringify(after);
      expect(serialized).not.toContain(String(COST_SENTINEL));
      expect(serialized).not.toMatch(/cost|group|markup|discount|userId/i);
    });
  });
});
