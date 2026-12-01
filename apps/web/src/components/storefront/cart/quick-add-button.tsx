"use client";

import { addToCart, openDrawer, useCartState } from "./cart-store";
import { cardCtaClass } from "./card-cta-class";

const INLINE =
  "inline-flex min-h-11 items-center rounded-full border border-line-control bg-surface-page px-4 text-sm font-semibold text-ink transition-colors duration-(--motion) hover:bg-card focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-50";

/**
 * «Adaugă în coș» dintr-o listă (cardurile de produs, piesele de schimb): adaugă cantitatea minimă comandabilă a variantei unice
 * a produsului. Serverul alege cantitatea și validează pasul, stocul și plafoanele; la succes se deschide sertarul coșului, care
 * anunță rezultatul. Primește doar varianta și texte: niciun preț (lista poate veni din cache).
 */
export function QuickAddButton({
  variantId,
  title,
  label,
  ariaLabel,
  presentation = "inline",
}: {
  variantId: string;
  title: string;
  label: string;
  ariaLabel: string;
  /** Doar aspectul: `inline` în rândurile unui tabel, `card` pe toată lățimea cardului de produs. */
  presentation?: "inline" | "card";
}) {
  const { busy } = useCartState();
  return (
    <button
      type="button"
      disabled={busy}
      aria-label={ariaLabel}
      data-quick-add
      onClick={async () => {
        const result = await addToCart(variantId, undefined, title);
        if (result.ok) openDrawer();
      }}
      className={presentation === "card" ? cardCtaClass("primary") : INLINE}
    >
      {label}
    </button>
  );
}
