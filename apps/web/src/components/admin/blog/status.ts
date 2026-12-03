import type { BlogStatus } from "@ecom/core";

/** Tonurile stărilor unui articol (docs/17 §4, 7a). */
export const BLOG_STATUS_VARIANT: Readonly<Record<BlogStatus, "success" | "info" | "neutral">> = {
  published: "success",
  scheduled: "info",
  draft: "neutral",
};
