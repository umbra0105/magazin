import type { ContactStatus } from "@ecom/core";

/** Tonurile stărilor unui mesaj (docs/17 §4, 7d). */
export const CONTACT_STATUS_VARIANT: Readonly<
  Record<ContactStatus, "info" | "neutral" | "success" | "warning">
> = {
  new: "info",
  read: "neutral",
  resolved: "success",
  spam: "warning",
};
