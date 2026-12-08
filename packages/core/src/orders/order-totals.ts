import { DomainError, vatFromGross } from "@ecom/shared";
import type { PaymentMethod } from "./payment-rules";

/**
 * Totalul unei comenzi, DOAR din sumele deja calculate: produsele vin din motorul de prețuri (prin `CartService`), transportul și
 * taxa de ramburs din oferta aleasă. Transportul și taxa sunt sume cu TVA INCLUS (ca prețurile produselor), iar TVA-ul se
 * extrage din fiecare cu aceeași cotă și aceeași funcție ca la linii (`vat.ts`, o rotunjire pe sumă). TVA-ul comenzii = suma TVA
 * pe linii + TVA transport + TVA taxă (docs/09 §2). Taxa de ramburs se aplică DOAR la plata cu ramburs.
 */

export interface OrderTotalsInput {
  /**
   * Totalul produselor (cu TVA) și TVA-ul lor (suma pe linii), din motorul de prețuri. Cu puncte de loialitate, motorul adaugă
   * reducerea și TVA-ul ei (Faza 15b): totalul comenzii devine banii de plată, iar TVA-ul = TVA linii − TVA reducere.
   */
  cart: {
    totalMinor: number;
    vatMinor: number;
    pointsDiscountMinor?: number;
    pointsDiscountVatMinor?: number;
    /**
     * Cuponul (Faza 17a), ca punctele: cu el, `totalMinor` și `vatMinor` de mai sus sunt ale liniilor DINAINTEA lui
     * (`couponLineAmounts`), iar reducerea și TVA-ul ei se scad aici.
     */
    couponDiscountMinor?: number;
    couponDiscountVatMinor?: number;
  };
  shippingMinor: number;
  /** Taxa de ramburs a ofertei; se ignoră dacă plata nu e rambursul. */
  codFeeMinor: number;
  paymentMethod: PaymentMethod;
  taxRateBps: number;
}

export interface OrderTotals {
  subtotalMinor: number;
  /** Toată reducerea de pe linii (cupon + puncte); prezentă DOAR când există. */
  discountMinor?: number;
  /** Partea de cupon din ea; prezentă DOAR cu cupon. */
  couponDiscountMinor?: number;
  shippingMinor: number;
  codFeeMinor: number;
  shippingTaxMinor: number;
  codFeeTaxMinor: number;
  taxMinor: number;
  totalMinor: number;
}

function assertMinor(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new DomainError(
      "ORDER_AMOUNT_INVALID",
      `Suma «${name}» nu este un număr întreg de bani ≥ 0`,
      {
        name,
      },
    );
  }
}

export function computeOrderTotals(input: OrderTotalsInput): OrderTotals {
  assertMinor(input.cart.totalMinor, "produse");
  assertMinor(input.cart.vatMinor, "TVA produse");
  assertMinor(input.shippingMinor, "transport");
  assertMinor(input.codFeeMinor, "taxă ramburs");
  const codFeeMinor = input.paymentMethod === "cod" ? input.codFeeMinor : 0;
  const shippingTaxMinor = vatFromGross(input.shippingMinor, input.taxRateBps);
  const codFeeTaxMinor = vatFromGross(codFeeMinor, input.taxRateBps);
  const couponMinor = input.cart.couponDiscountMinor ?? 0;
  const couponVatMinor = input.cart.couponDiscountVatMinor ?? 0;
  assertMinor(couponMinor, "reducere din cupon");
  assertMinor(couponVatMinor, "TVA reducere din cupon");
  assertMinor(input.cart.pointsDiscountMinor ?? 0, "reducere din puncte");
  assertMinor(input.cart.pointsDiscountVatMinor ?? 0, "TVA reducere din puncte");
  const discountMinor = couponMinor + (input.cart.pointsDiscountMinor ?? 0);
  const discountVatMinor = couponVatMinor + (input.cart.pointsDiscountVatMinor ?? 0);
  const totalMinor = input.cart.totalMinor - discountMinor + input.shippingMinor + codFeeMinor;
  // regula dură: reducerile ating doar produsele, iar comanda de 0 lei nu poate apărea
  if (discountMinor > 0 && (discountMinor > input.cart.totalMinor || totalMinor <= 0)) {
    throw new DomainError(
      "ORDER_AMOUNT_INVALID",
      couponMinor > 0
        ? "Reducerile depășesc suma pe care o pot acoperi"
        : "Reducerea din puncte depășește suma pe care o poate acoperi",
    );
  }
  if (!Number.isSafeInteger(totalMinor)) {
    throw new DomainError(
      "ORDER_AMOUNT_INVALID",
      "Totalul comenzii depășește valoarea maximă permisă",
    );
  }
  return {
    subtotalMinor: input.cart.totalMinor,
    ...(discountMinor > 0 ? { discountMinor } : {}),
    ...(couponMinor > 0 ? { couponDiscountMinor: couponMinor } : {}),
    shippingMinor: input.shippingMinor,
    codFeeMinor,
    shippingTaxMinor,
    codFeeTaxMinor,
    taxMinor: input.cart.vatMinor - discountVatMinor + shippingTaxMinor + codFeeTaxMinor,
    totalMinor,
  };
}
