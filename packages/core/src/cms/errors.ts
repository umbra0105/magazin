import { DomainError, ValidationError } from "@ecom/shared";

/** Lista la rulare: testul acțiunilor din admin verifică fiecare cod. */
export const CMS_ERROR_CODES = [
  "CMS_PAGE_NOT_FOUND",
  "CMS_SLUG_INVALID",
  "CMS_SLUG_RESERVED",
  "CMS_SLUG_TAKEN",
  "CMS_HOME_PROTECTED",
  "CMS_DRAFT_CONFLICT",
  "CMS_NOTHING_PUBLISHED",
  "CMS_REVISION_NOT_FOUND",
  "CMS_PRESET_NOT_FOUND",
  "CMS_PRESET_NAME_TAKEN",
  "CMS_PRESET_INVALID",
  "CMS_MENU_UNKNOWN",
  "CMS_MENU_TOO_DEEP",
  "CMS_MENU_TARGET_MISSING",
  "CMS_BANNER_NOT_FOUND",
  "CMS_BLOG_POST_NOT_FOUND",
  "CMS_BLOG_SLUG_TAKEN",
  "CMS_BLOG_ALREADY_PUBLISHED",
  "CMS_BLOG_CATEGORY_NOT_FOUND",
  "CMS_BLOG_CATEGORY_IN_USE",
  "CMS_FAQ_NOT_FOUND",
  "CMS_FAQ_CATEGORY_NOT_FOUND",
  "CMS_PORTFOLIO_WORK_NOT_FOUND",
  "CMS_PORTFOLIO_SLUG_TAKEN",
  "CMS_PORTFOLIO_TYPE_NOT_FOUND",
  "CMS_PORTFOLIO_TYPE_NAME_TAKEN",
  "CMS_PORTFOLIO_TYPE_IN_USE",
] as const;
export type CmsErrorCode = (typeof CMS_ERROR_CODES)[number];

export class CmsError extends DomainError {
  declare readonly code: CmsErrorCode;
  constructor(code: CmsErrorCode, message: string, details?: unknown) {
    super(code, message, details);
  }
}

export interface CmsIssue {
  /** Calea câmpului, ex. `blocks.0.data.title`, `slug`, `items.2.url`. */
  path: string;
  message: string;
}

/** Date invalide, cu fiecare problemă la câmpul ei (mesaje în română, gata de afișat). */
export function cmsValidationError(issues: readonly CmsIssue[]): ValidationError {
  return new ValidationError(issues[0]?.message ?? "Date invalide.", { issues: [...issues] });
}

export function cmsIssuesOf(error: unknown): CmsIssue[] {
  if (!(error instanceof ValidationError)) return [];
  const details = error.details as { issues?: unknown } | undefined;
  return Array.isArray(details?.issues) ? (details.issues as CmsIssue[]) : [];
}
