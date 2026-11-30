import type { Db } from "../db-tx";

/**
 * Voucherele cadou ale ACESTUI magazin (`db:seed:store`, Faza 15c): pornește DOAR funcția `vouchers`, o singură dată
 * (marcajul `vouchers.storeSeeded`): ce schimbă apoi adminul rămâne. Tratamentul TVA (`vouchers.taxMode`) nu îl pune niciun
 * seed: cât lipsește, voucherele nu se pot cumpăra și nu se pot folosi. Produsul «Voucher cadou» îl creează adminul.
 */
export async function seedStoreVouchers(db: Db): Promise<boolean> {
  const marker = await db.setting.findUnique({
    where: { key: "vouchers.storeSeeded" },
    select: { value: true },
  });
  if (marker?.value === true) return false;
  await db.featureFlag.upsert({
    where: { key: "vouchers" },
    create: { key: "vouchers", enabled: true },
    update: { enabled: true },
  });
  await db.setting.upsert({
    where: { key: "vouchers.storeSeeded" },
    create: { key: "vouchers.storeSeeded", group: "vouchers", value: true },
    update: { value: true },
  });
  return true;
}
