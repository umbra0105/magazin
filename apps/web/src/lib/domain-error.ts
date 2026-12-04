import type { DomainError } from "@ecom/shared";

/**
 * Recunoașterea erorilor de domeniu în acțiunile de comandă și de ofertă după FORMĂ și cod stabil, nu după clasă. În
 * build-ul de producție pagina și acțiunea au copii separate ale claselor, iar serviciile (ținute pe proces) sunt create de
 * oricare dintre ele: `instanceof` dă fals pentru o eroare aruncată de cealaltă copie, iar clientul primea mesajul generic.
 *
 * Forma unei `DomainError`: un `Error` cu proprietățile proprii `code` (MAJUSCULE legate prin «_») și `details` (puse de
 * constructor, chiar și goale). Erorile de sistem, ale bazei sau ale bibliotecilor nu au această formă, deci rămân erori
 * neașteptate, care se loghează.
 */
const STABLE_CODE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/;

export function isDomainError(error: unknown): error is DomainError {
  if (!(error instanceof Error)) return false;
  if (!Object.hasOwn(error, "code") || !Object.hasOwn(error, "details")) return false;
  const { code } = error as { code?: unknown };
  return typeof code === "string" && STABLE_CODE.test(code);
}

/** Date de intrare invalide (`ValidationError`): codul ei e fix. */
export function isValidationError(error: unknown): error is DomainError {
  return isDomainError(error) && error.code === "VALIDATION_ERROR";
}
