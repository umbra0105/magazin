import type { CartOwner } from "../cart/cart-service";
import { issueVoucher } from "../vouchers/voucher-ledger";
import { activateVoucherProduct } from "../vouchers/voucher-product";
import { NOW, type Harness } from "./checkout-fixtures";
import { setSetting } from "./loyalty-fixtures";
import type { TestTx } from "./rollback";

/**
 * Fixture-uri pentru vouchere (Faza 15c). Flag-ul și `taxMode` se pun în tranzacția testului, fără seed; datele pleacă din
 * ceasul injectat `NOW`.
 */
export const VOUCHER_DAY = 86_400_000;

export async function enableVouchers(
  tx: TestTx,
  overrides: Record<string, unknown> = {},
  featureOn = true,
): Promise<void> {
  await tx.featureFlag.upsert({
    where: { key: "vouchers" },
    create: { key: "vouchers", enabled: featureOn },
    update: { enabled: featureOn },
  });
  await tx.setting.deleteMany({ where: { group: "vouchers" } });
  for (const [name, value] of Object.entries({ taxMode: "single_purpose", ...overrides })) {
    await setSetting(tx, `vouchers.${name}`, value);
  }
}

export async function makeVoucher(
  tx: TestTx,
  valueMinor: number,
  options: { expiresInDays?: number; email?: string; message?: string } = {},
): Promise<{ id: string; code: string }> {
  const made = await issueVoucher(tx, {
    valueMinor,
    expiresAt: new Date(NOW.getTime() + (options.expiresInDays ?? 365) * VOUCHER_DAY),
    prefix: "",
    now: NOW,
    email: options.email ?? null,
    message: options.message ?? null,
  });
  return { id: made.voucherId, code: made.code };
}

export const VOUCHER_TEXTS = {
  title: "Voucher cadou",
  optionName: "Valoare",
  valueLabel: (priceMinor: number) => `${priceMinor / 100} lei`,
};

/** Activează vânzarea de vouchere și întoarce varianta unei valori. */
export async function voucherVariant(tx: TestTx, priceMinor = 20_000): Promise<string> {
  const { productId } = await activateVoucherProduct(tx, VOUCHER_TEXTS);
  const variant = await tx.productVariant.findFirstOrThrow({
    where: { productId, price: priceMinor },
  });
  return variant.id;
}

export const GIFT = { recipientEmail: "destinatar@exemplu.test", message: "La mulți ani!" };

export async function addGift(
  h: Harness,
  owner: CartOwner,
  priceMinor = 20_000,
  gift: unknown = GIFT,
): Promise<string> {
  const variantId = await voucherVariant(h.tx, priceMinor);
  await h.cart.add(owner, { variantId, quantity: "minimum", gift });
  return variantId;
}

export const voucherState = async (tx: TestTx, id: string) => {
  const row = await tx.voucher.findUniqueOrThrow({ where: { id } });
  return [row.status, row.balanceMinor] as const;
};
