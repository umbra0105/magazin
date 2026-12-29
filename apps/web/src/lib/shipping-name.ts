import { getStoreMessages } from "@/messages/store";

/**
 * Numele transportului pentru client. La transportul paletizat și la ridicare, numele puse de nucleu în date nu se arată:
 * textul vine din registru, ca magazinul să îl poată schimba. La curier și locker, numele sunt ale transportatorului.
 */
export function shippingName(shipping: {
  kind: string;
  carrier: string;
  service: string | null;
}): string {
  const text = getStoreMessages().storefront.checkout;
  if (shipping.kind === "pickup") return text.pickup;
  if (shipping.kind === "pallet") return text.offerPallet;
  return shipping.service ? `${shipping.carrier} — ${shipping.service}` : shipping.carrier;
}
