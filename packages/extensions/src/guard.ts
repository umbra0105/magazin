/**
 * Plasa a doua pentru datele care ajung la extensii (prima e schema strictă a fiecărui eveniment): orice câmp cu nume
 * sensibil (parole, chei, token-uri, prețul de achiziție și derivatele lui) la orice adâncime oprește livrarea.
 */
import { isSensitiveKey } from "@ecom/shared";

export function hasSensitiveKey(value: unknown, depth = 0): boolean {
  if (depth > 8 || value === null || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.some((item) => hasSensitiveKey(item, depth + 1));
  return Object.entries(value as Record<string, unknown>).some(
    ([key, child]) => isSensitiveKey(key) || hasSensitiveKey(child, depth + 1),
  );
}
