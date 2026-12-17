"use client";

import { Component, type ReactNode } from "react";

/**
 * Izolează un bloc din extensie (Faza 19): dacă randarea lui aruncă, pagina rămâne cu restul blocurilor și blocul dispare, în loc
 * să cadă toată pagina. Doar prezentare; nu atinge date.
 */
export class ExtensionBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}
