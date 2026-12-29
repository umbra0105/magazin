"use client";

import type { ReactNode } from "react";
import { markText } from "@/messages/editable/marks";
import { setBrowserTexts, type TextValues } from "@/messages/editable/text-store";

/** Doar în cadrul editorului: textele ciornei, fiecare cu semnul lui invizibil. */
export function PreviewTextsProvider({
  texts,
  children,
}: {
  texts: TextValues;
  children: ReactNode;
}) {
  if (typeof window !== "undefined") setBrowserTexts({ texts, decorate: markText });
  return children;
}
