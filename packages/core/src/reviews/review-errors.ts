import { DomainError } from "@ecom/shared";

/** Codurile stabile ale refuzurilor din recenzii; interfața le traduce în mesaje în română. */
export const REVIEW_ERROR_CODES = [
  "REVIEW_DISABLED",
  "REVIEW_NOT_ELIGIBLE",
  "REVIEW_PRODUCT_NOT_FOUND",
  "REVIEW_NOT_FOUND",
  "REVIEW_ALREADY_EXISTS",
  "REVIEW_RATE_LIMITED",
  "REVIEW_INVALID_TRANSITION",
  "REVIEW_REASON_REQUIRED",
  "REVIEW_NO_REPLY",
  "REVIEW_NOT_APPROVED",
] as const;
export type ReviewErrorCode = (typeof REVIEW_ERROR_CODES)[number];

export class ReviewError extends DomainError {
  declare readonly code: ReviewErrorCode;
  constructor(code: ReviewErrorCode, message: string, details?: unknown) {
    super(code, message, details);
  }
}
