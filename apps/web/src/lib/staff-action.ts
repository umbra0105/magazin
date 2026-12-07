import { isDomainError } from "./domain-error";

export interface StaffActionFailure {
  ok: false;
  code: string;
  /** Mesajul în română al erorii de domeniu; nu conține date personale. */
  message?: string;
}

/**
 * Eroarea unei acțiuni de utilizatori sau roluri ca rezultat. Se recunoaște după formă și cod, nu după clasă (copiile
 * separate din build-ul de producție). Orice altceva rămâne eroare neașteptată.
 */
export function staffFailure(error: unknown): StaffActionFailure {
  if (isDomainError(error)) {
    // refuzul de permisiune din serviciu rămâne refuz, nu un mesaj în formular
    if (error.code === "AUTH_FORBIDDEN" || error.code === "AUTH_UNAUTHENTICATED") throw error;
    return { ok: false, code: error.code, message: error.message };
  }
  if ((error as { name?: unknown } | null)?.name === "ZodError") {
    return { ok: false, code: "VALIDATION_ERROR" };
  }
  throw error;
}
