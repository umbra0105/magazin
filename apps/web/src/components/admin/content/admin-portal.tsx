"use client";

import type { ReactNode, ReactPortal } from "react";
import { createPortal } from "react-dom";

/**
 * Randează un dialog în afara formularului paginii, dar ÎN suprafața adminului (docs/17): un portal în `document.body` iese
 * din `[data-surface="admin"]` și dialogul ia culorile, fontul și raza vitrinei. În arborele React rămâne unde e chemat,
 * deci evenimentele urcă la fel.
 */
export function adminPortal(children: ReactNode): ReactPortal {
  return createPortal(children, document.querySelector('[data-surface="admin"]') ?? document.body);
}
