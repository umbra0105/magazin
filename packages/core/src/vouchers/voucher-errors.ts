import { DomainError, isErrorWithCode } from "@ecom/shared";

/**
 * Erorile voucherelor, cu coduri stabile. ⚠️ Mesajele și detaliile NU conțin niciodată codul voucherului, emailul sau mesajul.
 * `VOUCHER_INVALID` are mereu același text, ca să nu se poată afla ce coduri există.
 */
export const VOUCHER_ERROR_CODES = [
  "VOUCHER_INVALID",
  "VOUCHER_UNAVAILABLE",
  "VOUCHER_BALANCE_CHANGED",
  "VOUCHER_WITH_POINTS",
  "VOUCHER_NOT_APPLICABLE",
  "VOUCHER_RATE_LIMITED",
  "VOUCHER_NOT_FOUND",
  "VOUCHER_STATE_INVALID",
  "VOUCHER_ADJUST_INVALID",
  "VOUCHER_INCREASE_REFUSED",
  "VOUCHER_REASON_REQUIRED",
  "VOUCHER_WITHDRAW_REFUSED",
  /** Anularea comenzii de cumpărare e blocată: voucherul cumpărat a fost deja folosit. */
  "VOUCHER_PURCHASE_USED",
  "VOUCHER_CODE_COLLISION",
  "VOUCHER_PRODUCT_INVALID",
  "VOUCHER_RECIPIENT_REQUIRED",
] as const;
export type VoucherErrorCode = (typeof VOUCHER_ERROR_CODES)[number];

export function isVoucherError(error: unknown): error is VoucherError {
  return isErrorWithCode(error) && error.code.startsWith("VOUCHER_");
}

export class VoucherError extends DomainError {
  constructor(code: VoucherErrorCode, message: string, details?: unknown) {
    super(code, message, details);
  }
}

/** Singurul text pentru un cod greșit, expirat, folosit sau anulat. */
export const VOUCHER_INVALID_MESSAGE = "Cod invalid sau expirat";

export const invalidVoucher = (): VoucherError =>
  new VoucherError("VOUCHER_INVALID", VOUCHER_INVALID_MESSAGE);
