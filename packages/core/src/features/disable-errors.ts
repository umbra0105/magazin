import { DomainError } from "@ecom/shared";
import type { ImpactLine } from "./disable-impact";
import { FEATURE_FLAGS, type FeatureKey } from "./registry";

/**
 * Cum se oprește DOAR vânzarea de vouchere, fără să atingi voucherele clienților (probat în `voucher-product-draft`). Aceeași cale
 * e spusă în ecranul «Funcții».
 */
export const VOUCHER_SALE_ONLY_HINT =
  "Dacă vrei să oprești doar vânzarea, pune produsul «Voucher cadou» pe «Ciornă» (Setări → Vouchere → «Deschide produsul «Voucher cadou»»): voucherele deja emise rămân folosibile.";

/**
 * Oprirea unei funcții refuzată fiindcă ar pierde banii sau drepturile unui client (mini-faza `functii-optionale`, varianta A).
 * `blockers` sunt numere agregate, fără date personale și fără coduri; ecranul le transformă în propoziții.
 */
export class FeatureDisableBlockedError extends DomainError {
  constructor(
    readonly feature: FeatureKey,
    readonly blockers: readonly ImpactLine[],
  ) {
    super(
      "FEATURE_DISABLE_BLOCKED",
      [
        `Funcția «${FEATURE_FLAGS[feature]}» nu se poate opri: clienții au încă sold sau lucruri în curs.`,
        ...(feature === "vouchers" ? [VOUCHER_SALE_ONLY_HINT] : []),
      ].join(" "),
      { feature, blockers },
    );
  }
}
