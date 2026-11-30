/** Tonul pastilei de stare a unui voucher în admin (docs/17 §3). Textul stării se scrie mereu lângă culoare. */
export const VOUCHER_TONES: Record<string, "success" | "info" | "warning" | "danger"> = {
  active: "success",
  used: "info",
  expired: "warning",
  cancelled: "danger",
};
