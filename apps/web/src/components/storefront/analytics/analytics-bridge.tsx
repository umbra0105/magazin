"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { useCartState } from "@/components/storefront/cart/cart-store";
import {
  CONSENT_CHANGED_EVENT,
  analyticsConsentGiven,
  cartChanges,
  cartEvent,
  clearAnalyticsCookies,
  sendEvent,
  sendPageView,
  type CartLineSnapshot,
} from "@/lib/analytics-client";

const AFTER_CONSENT_MS = 400;

/**
 * Puntea măsurării în vitrină (Faza 17d), montată DOAR când Analytics e pornit și are ID valid. Face trei lucruri, toate doar cu
 * acordul pentru «analitice»: (1) trimite `page_view` la fiecare pagină (configurarea Google nu o face singură, ca adresele să
 * rămână curate); (2) trimite `add_to_cart` și `remove_from_cart` când se schimbă coșul din interfață, cu prețul PUBLIC al
 * produsului, nu cel din coș; (3) fără acord, șterge cookie-urile Google rămase în browser (de exemplu după o retragere).
 * Nu modifică coșul și nu citește nimic în afară de starea lui afișată.
 */
export function AnalyticsBridge({ currency }: { currency: string }) {
  const pathname = usePathname();
  const cart = useCartState();
  const previous = useRef<CartLineSnapshot[] | null>(null);

  // pagina curentă
  useEffect(() => {
    if (analyticsConsentGiven()) sendPageView();
    else clearAnalyticsCookies();
    const onConsent = () => {
      if (!analyticsConsentGiven()) return clearAnalyticsCookies();
      setTimeout(() => sendPageView(), AFTER_CONSENT_MS);
    };
    window.addEventListener(CONSENT_CHANGED_EVENT, onConsent);
    return () => window.removeEventListener(CONSENT_CHANGED_EVENT, onConsent);
  }, [pathname]);

  // modificările coșului
  useEffect(() => {
    const lines: CartLineSnapshot[] | null = cart.cart
      ? cart.cart.lines.map((line) => ({
          variantId: line.variantId,
          sku: line.sku,
          title: line.title,
          variantLabel: line.variantLabel,
          quantityTicks: line.quantityTicks,
        }))
      : null;
    const before = previous.current;
    previous.current = lines;
    // prima stare cunoscută e doar punctul de pornire, nu o adăugare în coș
    if (before === null || lines === null) return;
    const { added, removed } = cartChanges(before, lines);
    if (added.length > 0) sendEvent(cartEvent("add_to_cart", currency, added));
    if (removed.length > 0) sendEvent(cartEvent("remove_from_cart", currency, removed));
  }, [cart.cart, currency]);

  return null;
}
