import { giftVoucherSellable } from "../vouchers/voucher-gift";
import type { VoucherSettings } from "../vouchers/voucher-settings";
import type { ListingPrice } from "./listing-price";
import type { PublicAvailability } from "./public-availability";

/**
 * Ce buton primește cardul unui produs din liste (mini-faza `card-adauga-in-cos`): singurul loc care decide. Funcții PURE.
 *  - `add`: «Adaugă în coș», cu varianta unică. Cantitatea NU se alege aici: serverul pune minimul comandabil și validează
 *    pasul, stocul și plafoanele (`CartService.add` cu `"minimum"`), ca la piesele de schimb;
 *  - `choose`: «Alege opțiunile», legătură spre pagina produsului (acolo se cere o decizie: varianta sau datele cumpărării);
 *  - `none`: niciun buton (nu se poate comanda sau nu are preț); rămâne doar eticheta de stare.
 * La orice îndoială rezultatul e `choose`, niciodată un buton care pune în coș «pe nevăzute».
 */

/**
 * Ce cere pagina produsului înainte de cumpărare, în afară de variantă și cantitate: `quantity` = nimic altceva; `details` =
 * date scrise de cumpărător (voucherul cadou: destinatarul și mesajul); `closed` = produsul nu se poate cumpăra acum.
 */
export type PurchaseInput = "quantity" | "details" | "closed";

export function productPurchaseInput(product: {
  isGiftVoucher: boolean;
  /** Prețurile variantelor (la voucher: valorile lui). */
  prices: readonly number[];
  /** Setările voucherelor, cerute doar pentru un voucher; `null` = necitite, deci voucherul e închis. */
  vouchers: Pick<VoucherSettings, "sellable" | "denominations"> | null;
}): PurchaseInput {
  if (!product.isGiftVoucher) return "quantity";
  const vouchers = product.vouchers;
  if (!vouchers) return "closed";
  return product.prices.some((price) => giftVoucherSellable(vouchers as VoucherSettings, price))
    ? "details"
    : "closed";
}

export interface CardPurchaseInput {
  /** Varianta unică a produsului; `null` când are mai multe. */
  variantId: string | null;
  price: ListingPrice | null;
  availability: PublicAvailability;
  purchaseInput: PurchaseInput;
}

export type CardPurchaseAction =
  { kind: "add"; variantId: string } | { kind: "choose" } | { kind: "none" };

const NONE: CardPurchaseAction = { kind: "none" };
const CHOOSE: CardPurchaseAction = { kind: "choose" };

/** Un singur preț egal cu zero înseamnă «fără preț»; la un interval, există și variante cu preț. */
const hasPrice = (price: ListingPrice | null): boolean =>
  price !== null && (price.amount > 0 || price.isRange);

export function cardPurchaseAction(product: CardPurchaseInput): CardPurchaseAction {
  if (!product.availability.purchasable || !hasPrice(product.price)) return NONE;
  if (product.purchaseInput === "closed") return NONE;
  // doar `quantity` permite adăugarea directă: o valoare lipsă (intrare veche din cache) duce la pagina produsului
  if (product.variantId === null || product.purchaseInput !== "quantity") return CHOOSE;
  return { kind: "add", variantId: product.variantId };
}
