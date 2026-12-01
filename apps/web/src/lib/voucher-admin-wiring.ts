import { VoucherAdminService } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getAudit } from "./admin-writes";
import { getPaymentConfig } from "./payments";

const globalForVouchers = globalThis as unknown as { __ecomVoucherAdmin?: VoucherAdminService };

/** Voucherele cadou în admin (Faza 15c). Un singur serviciu per proces; permisiunile se verifică în serviciu. */
export function getVoucherAdminService(): VoucherAdminService {
  globalForVouchers.__ecomVoucherAdmin ??= new VoucherAdminService({
    db: getDb(),
    audit: getAudit(),
    // retragerea în 14 zile cere `payments.refund` (fără limită), deci limita rolului Suport nu intră în joc
    refundDeps: {
      db: getDb(),
      getProvider: (code: string) => getPaymentConfig().getProvider(code),
      now: () => new Date(),
      readLimitMinor: async () => null,
    },
  });
  return globalForVouchers.__ecomVoucherAdmin;
}
