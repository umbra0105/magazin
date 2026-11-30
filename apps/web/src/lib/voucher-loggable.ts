/**
 * Ce se poate loga dintr-o eroare când cererea poartă un cod de voucher: doar numele și codul ei. Mesajul, stiva sau
 * detaliile unei erori neașteptate (de exemplu a bazei) pot repeta argumentele cererii, deci și codul.
 */
export function loggableCheckoutError(error: unknown, hasVoucher: boolean): unknown {
  if (!hasVoucher) return error;
  return {
    name: error instanceof Error ? error.name : "Error",
    code: (error as { code?: unknown } | null)?.code ?? null,
  };
}
