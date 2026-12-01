import { Prisma } from "@ecom/db";
import { inTx, type Db } from "../db-tx";
import { generateUniqueSlug } from "../catalog/slug";
import { VoucherError } from "./voucher-errors";
import { readVoucherSettings } from "./voucher-settings";

/**
 * Produsul de sistem «Voucher cadou» (decizia 11): un produs DIGITAL, cu câte o variantă pentru fiecare valoare din
 * `vouchers.denominations` (prețul variantei = valoarea nominală), exclus din prețul de grup. Se creează din admin, prin
 * «Activează vânzarea de vouchere», nu din seed. Idempotent: a doua activare adaugă doar variantele lipsă. O variantă a cărei
 * valoare nu mai e în setări nu se șterge (comenzile o pot referi), dar nu se mai poate cumpăra (coșul verifică valoarea).
 */
export const VOUCHER_PRODUCT_SKU_PREFIX = "VOUCHER-";

const skuOf = (priceMinor: number): string =>
  `${VOUCHER_PRODUCT_SKU_PREFIX}${priceMinor % 100 === 0 ? priceMinor / 100 : `${priceMinor}B`}`;

export async function findVoucherProduct(
  db: Db,
): Promise<{ id: string; slug: string; status: string } | null> {
  return db.product.findFirst({
    where: { isGiftVoucher: true, deletedAt: null },
    orderBy: { createdAt: "asc" },
    select: { id: true, slug: true, status: true },
  });
}

export interface VoucherProductTexts {
  title: string;
  /** Numele opțiunii și eticheta fiecărei valori (texte din mesaje, editabile apoi din editorul de produs). */
  optionName: string;
  valueLabel: (priceMinor: number) => string;
}

export async function activateVoucherProduct(
  db: Db,
  input: VoucherProductTexts,
): Promise<{ productId: string; created: boolean; addedVariants: number }> {
  const title = input.title.trim();
  if (title === "") {
    throw new VoucherError("VOUCHER_PRODUCT_INVALID", "Titlul produsului lipsește");
  }
  const settings = await readVoucherSettings(db);
  if (!settings.sellable) {
    throw new VoucherError(
      "VOUCHER_UNAVAILABLE",
      "Vânzarea de vouchere cere funcția pornită și tratamentul TVA setat",
    );
  }
  return inTx(db, async (tx) => {
    // două activări simultane se serializează
    await tx.$executeRaw(
      Prisma.sql`SELECT pg_advisory_xact_lock(hashtext('voucher-product-activation'))`,
    );
    let product = await findVoucherProduct(tx);
    const created = product === null;
    if (!product) {
      const slug = await generateUniqueSlug(title, async (candidate) =>
        Boolean(await tx.product.findFirst({ where: { slug: candidate }, select: { id: true } })),
      );
      product = await tx.product.create({
        data: {
          slug,
          title,
          type: "digital",
          status: "active",
          isGiftVoucher: true,
          excludeFromGroupDiscount: true,
          manageStock: false,
          stockStatus: "instock",
        },
        select: { id: true, slug: true, status: true },
      });
    } else if (product.status !== "active") {
      await tx.product.update({ where: { id: product.id }, data: { status: "active" } });
    }
    const option =
      (await tx.productOption.findFirst({
        where: { productId: product.id },
        orderBy: { position: "asc" },
        select: { id: true },
      })) ??
      (await tx.productOption.create({
        data: { productId: product.id, name: input.optionName, position: 0 },
        select: { id: true },
      }));
    const existing = await tx.productVariant.findMany({
      where: { productId: product.id },
      select: { price: true, position: true },
    });
    const prices = new Set(existing.map((v) => v.price));
    let position = existing.reduce((max, v) => Math.max(max, v.position + 1), 0);
    let addedVariants = 0;
    for (const price of [...settings.denominations].sort((a, b) => a - b)) {
      if (prices.has(price)) continue;
      let sku = skuOf(price);
      for (
        let n = 2;
        await tx.productVariant.findFirst({ where: { sku }, select: { id: true } });
        n++
      ) {
        sku = `${skuOf(price)}-${n}`;
      }
      const variant = await tx.productVariant.create({
        data: { productId: product.id, sku, price, position, isDefault: position === 0 },
        select: { id: true },
      });
      const value = await tx.optionValue.create({
        data: { optionId: option.id, value: input.valueLabel(price), position },
        select: { id: true },
      });
      await tx.variantOptionValue.create({
        data: {
          variantId: variant.id,
          productId: product.id,
          optionId: option.id,
          optionValueId: value.id,
        },
      });
      position += 1;
      addedVariants += 1;
    }
    return { productId: product.id, created, addedVariants };
  });
}
