/** Eroare de domeniu cu cod stabil (nu se schimbă între versiuni; clienții API se bazează pe el). */
export class DomainError extends Error {
  readonly code: string;
  readonly details?: unknown;

  constructor(code: string, message: string, details?: unknown) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.details = details;
  }
}

/** Un cod stabil: MAJUSCULE și cifre legate prin «_» (de exemplu `SHIPPING_REFUSED`). */
const STABLE_CODE = /^[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+$/;

/**
 * Recunoașterea unei erori de domeniu după FORMĂ și cod stabil, nu după clasă; cu `code`, cere exact acel cod. În build-ul de
 * producție aceleași module pot exista în două copii, iar un obiect ținut pe proces (de exemplu un curier) aruncă erorile copiei
 * care l-a creat: `instanceof` pe clasele proiectului dă fals pentru ele.
 *
 * Forma: un `Error` cu proprietățile proprii `code` și `details` (puse de constructorul `DomainError`, chiar și goale). Erorile
 * de sistem, ale bazei sau ale bibliotecilor nu o au.
 */
export function isErrorWithCode(error: unknown, code?: string): error is DomainError {
  if (!(error instanceof Error)) return false;
  if (!Object.hasOwn(error, "code") || !Object.hasOwn(error, "details")) return false;
  const actual = (error as { code?: unknown }).code;
  if (typeof actual !== "string" || !STABLE_CODE.test(actual)) return false;
  return code === undefined || actual === code;
}

/** Date de intrare invalide (formulare, API, setări). */
export class ValidationError extends DomainError {
  constructor(message: string, details?: unknown) {
    super("VALIDATION_ERROR", message, details);
  }
}

/** Nu există utilizator autentificat (sesiune lipsă sau expirată). */
export class UnauthenticatedError extends DomainError {
  constructor(message = "Autentificarea este necesară") {
    super("AUTH_UNAUTHENTICATED", message);
  }
}

/** Utilizatorul e autentificat, dar nu are permisiunea cerută. */
export class ForbiddenError extends DomainError {
  constructor(permission: string) {
    super("AUTH_FORBIDDEN", "Nu ai permisiunea necesară pentru această acțiune", { permission });
  }
}

/** Un serviciu extern (storage, plăți, curier, facturare) a eșuat sau a fost configurat greșit. */
export class IntegrationError extends DomainError {
  /** Marcajul după care se recunoaște și când e aruncată de altă copie a clasei (vezi `isIntegrationError`). */
  readonly integration = true;
}

/** O eroare de furnizor extern, recunoscută după formă și marcaj, nu după clasă (vezi `isErrorWithCode`). */
export function isIntegrationError(error: unknown): error is IntegrationError {
  return isErrorWithCode(error) && (error as { integration?: unknown }).integration === true;
}
