/**
 * Media recenziilor ca text, din ZECIMI de stea (45 → «4,5»), cu separatorul zecimal al limbii magazinului. Doar aritmetică
 * întreagă pe valoarea stocată; fără `float` în calcul.
 */
export function formatTenths(tenths: number, locale: string): string {
  const safe = Math.max(0, Math.min(50, Math.round(tenths)));
  const separator =
    new Intl.NumberFormat(locale).formatToParts(1.1).find((part) => part.type === "decimal")
      ?.value ?? ".";
  return `${Math.trunc(safe / 10)}${separator}${safe % 10}`;
}

/** Ponderea unui număr în total, în procente întregi (pentru bara histogramei); 0 fără total. */
export function sharePercent(part: number, total: number): number {
  if (total <= 0 || part <= 0) return 0;
  return Math.max(0, Math.min(100, Math.round((part * 100) / total)));
}
