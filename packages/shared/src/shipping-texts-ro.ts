/**
 * Numele transporturilor ale căror texte se schimbă din administrare («Editor pe site», zona de finalizare a comenzii):
 * un singur loc, folosit și de magazin, și de emailuri, ca numele să fie același în amândouă.
 */
export const shippingTextsRo = {
  pickup: "Ridicare personală",
  offerPallet: "Transport paletizat (marfă grea sau voluminoasă)",
} as const;

/** Cheile sub care se salvează schimbarea lor. */
export const SHIPPING_TEXT_KEYS = {
  pickup: "storefront.checkout.pickup",
  offerPallet: "storefront.checkout.offerPallet",
} as const;

/**
 * Numele transportului pentru client. La transportul paletizat și la ridicare, numele puse de nucleu în date nu se arată:
 * se arată textul magazinului. La curier și locker, numele sunt ale transportatorului.
 */
export function shippingDisplayName(
  shipping: { kind: string; carrier: string; service: string | null },
  names: { pickup: string; offerPallet: string },
): string {
  if (shipping.kind === "pickup") return names.pickup;
  if (shipping.kind === "pallet") return names.offerPallet;
  return shipping.service ? `${shipping.carrier} — ${shipping.service}` : shipping.carrier;
}
