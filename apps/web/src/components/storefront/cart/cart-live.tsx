"use client";

import { X } from "lucide-react";
import { getStoreMessages } from "@/messages/store";
import { dismissNotice, useCartState } from "./cart-store";

const m = getStoreMessages().storefront.cart;

/** Nota de pe ecran stă sus, ca să nu acopere bara «Adaugă în coș» de pe telefon sau bannerul de cookie-uri. */
const ON_SCREEN =
  "fixed inset-x-3 top-3 z-50 mx-auto flex max-w-md items-center gap-3 rounded-card bg-tone-problem-bg py-2 pl-4 pr-2 text-sm font-medium text-tone-problem-fg shadow-drawer";

/**
 * Regiunea `aria-live` a coșului: anunță rezultatul fiecărei acțiuni (adăugat, actualizat, motivul unui refuz). Un singur exemplar
 * pe pagină. De obicei e ascunsă vizual; refuzul de la «Adaugă în coș» se vede pe ecran, în aceeași regiune.
 */
export function CartLive() {
  const { message } = useCartState();
  const onScreen = message?.onScreen === true;
  return (
    <div
      className={onScreen ? ON_SCREEN : "sr-only"}
      data-cart-notice={onScreen ? "" : undefined}
      role={message?.kind === "error" ? "alert" : "status"}
      aria-live="polite"
    >
      {message ? (
        <span key={message.id} className="flex-1">
          {message.text}
        </span>
      ) : null}
      {onScreen ? (
        <button
          type="button"
          onClick={dismissNotice}
          aria-label={m.dismissNotice}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      ) : null}
    </div>
  );
}
