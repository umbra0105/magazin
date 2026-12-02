"use client";

import type { FieldControlProps } from "./field-types";

/**
 * PROVIZORIU, în așteptarea deciziei utilizatorului (🛑 din Faza 16a): editorul vizual al descrierii produselor are
 * butonul de imagine fix, deci nu se poate refolosi la «Text liber» fără modificarea codului produselor. Până la decizie,
 * câmpul nu se editează; conținutul existent se păstrează neschimbat.
 */
export function RichTextField({ id, label }: FieldControlProps) {
  return (
    <p
      id={id}
      data-rich-text-pending
      role="note"
      className="rounded-lg bg-surface-subtle p-3 text-body"
    >
      {label}: editorul acestui bloc nu este încă disponibil.
    </p>
  );
}
