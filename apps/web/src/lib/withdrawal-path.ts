/**
 * Adresa funcției de retragere din contract (OUG 34/2014 art. 11^1). Modul fără dependențe: îl folosesc și componentele
 * client (urmărirea comenzii). Adresa apare și în emailuri și în paginile legale.
 */
export const WITHDRAWAL_PATH = "/retragere";

/** `orderNumber` doar precompletează numărul comenzii în formular. */
export const withdrawalHref = (orderNumber?: string): string =>
  orderNumber ? `${WITHDRAWAL_PATH}?comanda=${encodeURIComponent(orderNumber)}` : WITHDRAWAL_PATH;
