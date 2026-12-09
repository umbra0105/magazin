import type { ReviewStatus } from "@ecom/core";

/** Tonurile stărilor unei recenzii (docs/17 §4, 11a): în așteptare = Atenție, publicată = Succes, respinsă = Neutru. */
export const REVIEW_STATUS_VARIANT: Readonly<
  Record<ReviewStatus, "warning" | "success" | "neutral">
> = {
  pending: "warning",
  approved: "success",
  rejected: "neutral",
};

/** Adresa din bara de adrese a fiecărei vederi (română, ca la mesajele de contact). */
export const REVIEW_VIEW_PARAM: Readonly<Record<ReviewStatus, string>> = {
  pending: "in-asteptare",
  approved: "publicate",
  rejected: "respinse",
};
