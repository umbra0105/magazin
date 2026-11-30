import { parseMoneyInput } from "./money-input";

/**
 * Valorile de vânzare scrise în lei → bani. Se despart prin «;», rând nou sau virgulă; o virgulă urmată de una sau două
 * cifre și apoi de altceva decât o cifră e zecimală («200,50; 500»). `null` dacă o bucată nu e o sumă.
 */
export function parseDenominations(text: string): number[] | null {
  const parts = text
    .split(/[;\n]|,\s+|,(?!\d{1,2}(?!\d))/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
  const values = parts.map((part) => parseMoneyInput(part));
  return values.every((value): value is number => value !== null && value > 0) ? values : null;
}
