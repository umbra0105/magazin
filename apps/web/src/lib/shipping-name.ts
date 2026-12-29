import { shippingDisplayName } from "@ecom/shared/shipping-texts-ro";
import { getStoreMessages } from "@/messages/store";

/** Numele transportului pentru client, cu textele magazinului (aceeași regulă ca în emailuri). */
export function shippingName(shipping: {
  kind: string;
  carrier: string;
  service: string | null;
}): string {
  return shippingDisplayName(shipping, getStoreMessages().storefront.checkout);
}
