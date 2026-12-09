import { netFromGross, vatFromGross } from "@ecom/shared";
import type { OfferKind, ShippingClass } from "../shipping/types";
import type { PricedLine } from "./engine";

/**
 * Calculele cuponului care stau în afara lanțului din `engine.ts` (Faza 17a). Funcții pure.
 *
 * `couponCapMinor`: un cupon nu poate duce comanda sub minimul de plată, după aceeași regulă ca punctele: suma de plătit rămâne
 * cel puțin cât transportul și cel puțin `minCashMinor`. Reducerea se plafonează, comanda nu se refuză.
 *
 * `couponLineAmounts`: pe comandă și pe factură cuponul se scrie ca punctele. Linia păstrează valoarea de dinaintea lui, cu TVA-ul
 * ei, iar reducerea și TVA-ul reducerii (extras din brut) stau separat. Fără cupon, sumele sunt exact cele ale motorului.
 *
 * Pe o linie cu cupon ȘI puncte factura are un singur rând de reducere, cu TVA-ul extras din suma lor. De aceea TVA-ul
 * cuponului e diferența dintre TVA-ul acelei sume și TVA-ul punctelor (poate diferi cu un ban de TVA-ul cuponului singur).
 */
export function couponCapMinor(input: {
  productsMinor: number;
  shippingMinor: number;
  minCashMinor: number;
}): number {
  const floor = Math.max(input.shippingMinor, input.minCashMinor);
  return Math.max(
    0,
    Math.min(input.productsMinor, input.productsMinor + input.shippingMinor - floor),
  );
}

/**
 * Cât din transportul ofertei alese acoperă un cupon de transport gratuit. Ca la pragul de transport gratuit, o singură linie
 * fizică neeligibilă (clasă nepermisă, produs sau categorie excluse) oprește scutirea pentru toată comanda; ridicarea din
 * magazin și transportul deja gratuit nu au ce acoperi.
 */
export function couponShippingMinor(input: {
  offerPriceMinor: number;
  offerKind: OfferKind;
  /** Liniile FIZICE ale coșului. */
  lines: ReadonlyArray<{
    productId: string;
    categoryIds: readonly string[];
    shippingClass: ShippingClass;
  }>;
  allowedClasses: readonly ShippingClass[];
  excludedProductIds: readonly string[];
  excludedCategoryIds: readonly string[];
  maxShippingMinor: number | null;
  productsMinor: number;
  minCashMinor: number;
}): number {
  if (input.offerKind === "pickup" || input.offerPriceMinor <= 0 || input.lines.length === 0) {
    return 0;
  }
  const eligible = input.lines.every(
    (line) =>
      input.allowedClasses.includes(line.shippingClass) &&
      !input.excludedProductIds.includes(line.productId) &&
      !line.categoryIds.some((id) => input.excludedCategoryIds.includes(id)),
  );
  if (!eligible) return 0;
  const wanted = Math.min(input.offerPriceMinor, input.maxShippingMinor ?? input.offerPriceMinor);
  const aboveMinimum = input.productsMinor + input.offerPriceMinor - input.minCashMinor;
  return Math.max(0, Math.min(wanted, aboveMinimum));
}

export interface CouponLineAmounts {
  lineTotalMinor: number;
  netMinor: number;
  taxMinor: number;
  couponDiscountMinor: number;
  couponDiscountTaxMinor: number;
}

export function couponLineAmounts(line: PricedLine): CouponLineAmounts {
  if (line.couponMinor === 0) {
    return {
      lineTotalMinor: line.totalMinor,
      netMinor: line.netMinor,
      taxMinor: line.vatMinor,
      couponDiscountMinor: 0,
      couponDiscountTaxMinor: 0,
    };
  }
  const gross = line.totalMinor + line.couponMinor;
  const net = netFromGross(gross, line.taxRateBps);
  return {
    lineTotalMinor: gross,
    netMinor: net,
    taxMinor: gross - net,
    couponDiscountMinor: line.couponMinor,
    couponDiscountTaxMinor:
      vatFromGross(line.couponMinor + (line.pointsDiscountMinor ?? 0), line.taxRateBps) -
      (line.pointsDiscountVatMinor ?? 0),
  };
}
