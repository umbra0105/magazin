/** Limitele portofoliului. Lungimile de text au aceleași valori ca CHECK-urile din migrație. */

export const PORTFOLIO_TITLE_MAX = 200;
export const PORTFOLIO_LOCALITY_MAX = 120;
export const PORTFOLIO_DURATION_MAX = 120;
export const PORTFOLIO_CTA_MAX = 300;
export const PORTFOLIO_SEO_TITLE_MAX = 200;
export const PORTFOLIO_SEO_DESCRIPTION_MAX = 500;
export const PORTFOLIO_ALT_MAX = 160;
export const PORTFOLIO_TYPE_NAME_MAX = 80;

export const PORTFOLIO_GALLERY_MAX = 40;
export const PORTFOLIO_STEPS_MAX = 20;
export const PORTFOLIO_STEP_TITLE_MAX = 160;
export const PORTFOLIO_STEP_TEXT_MAX = 2000;
export const PORTFOLIO_EQUIPMENT_MAX = 40;
export const PORTFOLIO_EQUIPMENT_ITEM_MAX = 160;
export const PORTFOLIO_FAQ_MAX = 20;
export const PORTFOLIO_QUESTION_MAX = 300;
export const PORTFOLIO_ANSWER_MAX = 2000;

/** Câmpurile de text bogat ale unei lucrări (HTML sanitizat, fără imagini). */
export const PORTFOLIO_RICH_FIELDS = [
  "clientRequest",
  "suitedFor",
  "costFactors",
  "maintenance",
] as const;
export type PortfolioRichField = (typeof PORTFOLIO_RICH_FIELDS)[number];

export const PORTFOLIO_STATUSES = ["draft", "published"] as const;
export type PortfolioStatus = (typeof PORTFOLIO_STATUSES)[number];
