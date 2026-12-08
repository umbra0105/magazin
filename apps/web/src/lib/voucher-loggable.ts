/**
 * Ce se poate loga dintr-o eroare când cererea poartă un cod (voucher sau reducere): doar numele și codul ei. Mesajul, stiva sau
 * detaliile unei erori neașteptate (de exemplu a bazei) pot repeta argumentele cererii, deci și codul.
 */
export function loggableCheckoutError(error: unknown, hasCode: boolean): unknown {
  if (!hasCode) return error;
  return {
    name: error instanceof Error ? error.name : "Error",
    code: (error as { code?: unknown } | null)?.code ?? null,
  };
}
