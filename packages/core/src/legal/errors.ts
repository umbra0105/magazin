import { DomainError } from "@ecom/shared";

/** Lista la rulare: testul acțiunilor din admin verifică fiecare cod. */
export const LEGAL_ERROR_CODES = [
  "LEGAL_VERSION_NOT_FOUND",
  "LEGAL_DRAFT_EXISTS",
  "LEGAL_NOT_DRAFT",
  "LEGAL_DRAFT_CHANGED",
  "LEGAL_NOT_REVIEWED",
  "LEGAL_EMPTY",
  "LEGAL_PLACEHOLDERS",
  "LEGAL_NO_WITHDRAWAL_FORM",
] as const;
export type LegalErrorCode = (typeof LEGAL_ERROR_CODES)[number];

export class LegalError extends DomainError {
  declare readonly code: LegalErrorCode;
  constructor(code: LegalErrorCode, message: string, details?: unknown) {
    super(code, message, details);
  }
}
