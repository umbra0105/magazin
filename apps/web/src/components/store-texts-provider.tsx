"use client";

import type { ReactNode } from "react";
import { setBrowserTexts, type TextValues } from "@/messages/editable/text-store";

/** Textele publicate de administrator, puse la dispoziția componentelor din browser înainte să se randeze. Nu desenează nimic. */
export function StoreTextsProvider({
  texts,
  children,
}: {
  texts: TextValues;
  children: ReactNode;
}) {
  if (typeof window !== "undefined") setBrowserTexts({ texts });
  return children;
}
