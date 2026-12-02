import type { FaqStatus } from "@ecom/core";

/** Tonurile stărilor (docs/17 §4, 7a): «Publicată» = succes, «Ciornă» = neutru. */
export const FAQ_STATUS_VARIANT: Readonly<Record<FaqStatus, "success" | "neutral">> = {
  published: "success",
  draft: "neutral",
};
