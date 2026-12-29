import type { CheckoutPreview, PaymentMethodAvailability, RateOffer } from "@ecom/core";
import { getMessages } from "@/messages";
import { couponReasonText } from "./cart-dto";
import { formatStoreMoney } from "./money-input";
import { shippingName } from "./shipping-name";

/**
 * Previzualizarea checkout-ului pentru interfață: toate textele (bani, termene, motivele pentru care o metodă lipsește) gata
 * formatate pe SERVER, ca în browser să nu ajungă nicio regulă de preț, de livrare sau de ramburs. Funcție PURĂ, testată pe
 * valori: primește rezultatul `CheckoutService.preview` și formatul (moneda și limba din setări).
 */

const m = () => getMessages().storefront.checkout;

/** Mesajul erorii de voucher după cod, din textele editabile; nucleul dă doar codul. */
function voucherErrorText(code: string): string {
  const errors: Record<string, string> = m().errors;
  return errors[code] ?? m().errors.failed;
}

export interface CheckoutFormat {
  currency: string;
  locale: string;
  /** Programul de ridicare personală (`company.pickupHours`), dacă e completat; apare lângă adresa de ridicare. */
  pickupHours?: string | null;
}

export interface CheckoutOfferDto {
  code: string;
  kind: "courier" | "easybox" | "pickup" | "pallet";
  label: string;
  priceText: string;
  free: boolean;
  daysText: string | null;
  /** Doar ridicarea personală: adresa MAGAZINULUI, formatată («Adresa de ridicare: …»); altfel `null`. */
  addressLine: string | null;
  /** Doar ridicarea personală: adresa magazinului, fără prefix (pentru rezumate); altfel `null`. */
  addressText: string | null;
  /** Doar ridicarea personală, doar când programul e completat în setări: «Program de ridicare: …»; altfel `null`. */
  hoursLine: string | null;
  /** Tarif demonstrativ (furnizorul DEMO): se arată cu o etichetă, ca să nu fie luat drept tarif real. */
  demo: boolean;
}

export interface CheckoutMethodDto {
  method: "cod" | "bank_transfer" | "card" | "voucher";
  available: boolean;
  label: string;
  helpText: string;
  reasonText: string | null;
}

/** Punctele de loialitate la finalizarea comenzii (Faza 15b); toate textele gata formatate. */
export interface CheckoutLoyaltyDto {
  /** Câmpul «Folosește punctele»; `null` = nu se pot folosi acum. */
  redeem: { maxPoints: number; minPoints: number; balanceText: string; maxText: string } | null;
  appliedPoints: number;
  appliedText: string | null;
  /** «Primești X puncte…» sau, la oaspete, «Creează cont și primești X puncte…». */
  note: string | null;
  /** Faza 15c: de ce punctele nu se pot folosi acum (e aplicat un voucher). */
  blockedText?: string;
}

/** Voucherul cadou la finalizarea comenzii (Faza 15c). Codul întreg nu se întoarce niciodată în browser. */
export interface CheckoutVoucherDto {
  /** Câmpul de cod se oferă (coșul are și altceva decât vouchere). */
  offered: boolean;
  appliedText: string | null;
  /** Suma reținută afișată, trimisă înapoi la plasare; `null` fără voucher aplicat. */
  amountMinor: number | null;
  errorText: string | null;
}

/** Codul de reducere la finalizarea comenzii (Faza 17a). */
export interface CheckoutCouponDto {
  code: string;
  applied: boolean;
  statusText: string;
  /** Cât aduce acum (produse și transport), trimis înapoi la plasare. */
  amountMinor: number;
}

export interface CheckoutPreviewDto {
  /** Prezent doar când coșul are un cod scris. */
  coupon?: CheckoutCouponDto;
  loyalty: CheckoutLoyaltyDto | null;
  /** Doar cu voucherele pornite; lipsește altfel. */
  voucher?: CheckoutVoucherDto;
  /** Bifa de la cumpărarea unui voucher cadou, când coșul are unul. */
  voucherConsent?: { text: string; version: string };
  blocked: { code: string } | null;
  /** Faza 14c: coșul are produse digitale / doar produse digitale (fără pas de livrare, fără ramburs). */
  digital: { present: boolean; only: boolean };
  destination: { countyName: string; localityName: string } | null;
  offers: CheckoutOfferDto[];
  selectedOfferCode: string | null;
  fallbackUsed: boolean;
  incomplete: boolean;
  leadTimeText: string | null;
  methods: CheckoutMethodDto[] | null;
  totals: {
    productsText: string;
    shippingText: string;
    shippingFree: boolean;
    codFeeText: string | null;
    /** Reducerea din puncte, ca linie separată («−50,00 lei»), doar când s-au ales puncte. */
    discountText: string | null;
    /** Rândul cuponului (Faza 17a), doar când scade ceva din produse. */
    coupon?: { label: string; amountText: string };
    vatText: string | null;
    totalText: string;
    totalMinor: number;
    /** Faza 15c: voucherul e o plată, deci apare SUB total, urmat de «De plătit». */
    voucher?: { label: string; amountText: string; payableText: string };
  } | null;
}

export interface DtoLimits {
  codMaxIndividualMinor: number;
  codMaxCompanyMinor: number;
}

function offerDto(offer: RateOffer, format: CheckoutFormat): CheckoutOfferDto {
  const text = m();
  const days = offer.estimatedDays;
  return {
    code: offer.code,
    kind: offer.kind,
    label: shippingName(offer),
    priceText:
      offer.priceMinor === 0
        ? text.free
        : formatStoreMoney(offer.priceMinor, format.currency, format.locale),
    free: offer.priceMinor === 0,
    daysText:
      offer.kind === "pickup"
        ? text.pickupLede
        : offer.kind === "pallet" && offer.pallets
          ? text.palletCount(offer.pallets)
          : days === null
            ? null
            : text.days(days),
    addressLine:
      offer.kind === "pickup" && offer.pickupAddress
        ? text.pickupAddress(offer.pickupAddress.text)
        : null,
    addressText: offer.kind === "pickup" ? (offer.pickupAddress?.text ?? null) : null,
    hoursLine:
      offer.kind === "pickup" && format.pickupHours ? text.pickupHours(format.pickupHours) : null,
    demo: offer.demo,
  };
}

function methodDto(
  entry: PaymentMethodAvailability,
  offer: RateOffer | null,
  limits: DtoLimits,
  format: CheckoutFormat,
  isCompany: boolean,
): CheckoutMethodDto {
  const text = m();
  const money = (minor: number) => formatStoreMoney(minor, format.currency, format.locale);
  if (entry.method === "voucher") {
    return {
      method: "voucher",
      available: true,
      label: text.voucher.paymentLabel,
      helpText: text.voucher.paymentHelp,
      reasonText: null,
    };
  }
  if (entry.method === "card") {
    return {
      method: "card",
      available: true,
      label: text.paymentCard,
      helpText: text.paymentCardHelp,
      reasonText: null,
    };
  }
  if (entry.method === "bank_transfer") {
    return {
      method: "bank_transfer",
      available: entry.available,
      label: text.paymentTransfer,
      helpText: text.paymentTransferHelp,
      reasonText: null,
    };
  }
  const fee = offer?.codFeeMinor ?? 0;
  const reason = entry.available
    ? null
    : entry.reason === "has_on_order_line"
      ? text.codReasons.has_on_order_line
      : entry.reason === "over_limit_company"
        ? text.codReasons.over_limit_company(money(limits.codMaxCompanyMinor))
        : text.codReasons.over_limit_individual(
            money(isCompany ? limits.codMaxCompanyMinor : limits.codMaxIndividualMinor),
          );
  return {
    method: "cod",
    available: entry.available,
    label: text.paymentCod,
    helpText:
      offer?.kind === "pallet"
        ? fee > 0
          ? text.paymentCodHelpPallet(money(fee))
          : text.paymentCodFreePallet
        : offer?.kind === "pickup"
          ? fee > 0
            ? text.paymentCodHelpPickup(money(fee))
            : text.paymentCodFreePickup
          : fee > 0
            ? text.paymentCodHelp(money(fee))
            : text.paymentCodFree,
    reasonText: reason,
  };
}

export const pointsText = (points: number): string => m().loyalty.pointsCount(points);

/**
 * Rândul de sub totalul de plată: «Vei primi X puncte» sau, la oaspete, «Creează cont și primești X puncte». Numărul vine din
 * nucleu (aceeași regulă ca la acordare). `null` = nimic de afișat: program oprit, grup care nu acumulează sau zero puncte.
 */
export function pointsNote(loyalty: CheckoutPreview["loyalty"]): string | null {
  if (!loyalty?.earns || loyalty.earnEstimate <= 0) return null;
  const text = m().loyalty;
  return (loyalty.signedIn ? text.earnMember : text.earnGuest)(pointsText(loyalty.earnEstimate));
}

function loyaltyDto(
  preview: CheckoutPreview,
  money: (minor: number) => string,
): CheckoutLoyaltyDto | null {
  const loyalty = preview.loyalty;
  if (!loyalty) return null;
  const text = m().loyalty;
  const redeem = loyalty.redeem;
  const value = (points: number) => money(points * (redeem?.pointValueMinor ?? 0));
  return {
    redeem: redeem
      ? {
          maxPoints: redeem.maxPoints,
          minPoints: redeem.minPoints,
          balanceText: text.balance(pointsText(loyalty.balance), value(loyalty.balance)),
          maxText: text.max(pointsText(redeem.maxPoints), value(redeem.maxPoints)),
        }
      : null,
    appliedPoints: loyalty.appliedPoints,
    appliedText:
      redeem && loyalty.appliedPoints > 0
        ? text.applied(pointsText(loyalty.appliedPoints), value(loyalty.appliedPoints))
        : null,
    note: pointsNote(loyalty),
    ...(loyalty.blockedByVoucher ? { blockedText: text.blockedByVoucher } : {}),
  };
}

function voucherDto(
  voucher: NonNullable<CheckoutPreview["voucher"]>,
  money: (minor: number) => string,
): CheckoutVoucherDto {
  const text = m().voucher;
  const applied = voucher.applied;
  return {
    offered: voucher.offered,
    appliedText: applied
      ? text.applied(money(applied.balanceMinor), money(applied.remainingMinor))
      : null,
    amountMinor: applied?.amountMinor ?? null,
    errorText: voucher.error ? voucherErrorText(voucher.error.code) : null,
  };
}

function couponDto(
  preview: CheckoutPreview,
  money: (minor: number) => string,
): CheckoutCouponDto | null {
  const coupon = preview.coupon;
  if (!coupon) return null;
  const text = getMessages().storefront.coupon;
  const minimum = preview.view.coupon?.minSubtotalMinor ?? null;
  const shipping =
    coupon.type !== "free_shipping" || preview.digital?.only
      ? null
      : coupon.shippingDiscountMinor > 0
        ? text.shippingCovered(money(coupon.shippingDiscountMinor))
        : preview.selectedOffer
          ? text.shippingNotCovered
          : text.freeShippingLater;
  return {
    code: coupon.code,
    applied: coupon.refusal === null,
    statusText: coupon.refusal
      ? text.inactive(coupon.code, couponReasonText(coupon.refusal, minimum, money))
      : [text.applied(coupon.code), shipping].filter(Boolean).join(" "),
    amountMinor: coupon.discountMinor + coupon.shippingDiscountMinor,
  };
}

export function toCheckoutPreviewDto(
  preview: CheckoutPreview,
  format: CheckoutFormat,
  limits: DtoLimits,
  options: { isCompany: boolean },
): CheckoutPreviewDto {
  const text = m();
  const money = (minor: number) => formatStoreMoney(minor, format.currency, format.locale);
  const offers = preview.shipping?.offers.map((offer) => offerDto(offer, format)) ?? [];
  const reference = preview.selectedOffer ?? preview.shipping?.offers[0] ?? null;
  const applied = preview.voucher?.applied ?? null;
  const coupon = couponDto(preview, money);
  const couponMinor = preview.totals?.couponDiscountMinor ?? 0;
  const pointsMinor = (preview.totals?.discountMinor ?? 0) - couponMinor;
  return {
    ...(coupon ? { coupon } : {}),
    loyalty: loyaltyDto(preview, money),
    ...(preview.voucher ? { voucher: voucherDto(preview.voucher, money) } : {}),
    ...(preview.giftVoucher ? { voucherConsent: preview.giftVoucher.consent } : {}),
    // doar codul: textul erorii din nucleu nu pleacă la client
    blocked: preview.blocked && { code: preview.blocked.code },
    digital: preview.digital ?? { present: false, only: false },
    destination: preview.destination,
    offers,
    selectedOfferCode: preview.selectedOffer?.code ?? null,
    fallbackUsed: preview.shipping?.fallbackUsed ?? false,
    incomplete: preview.shipping?.incomplete ?? false,
    leadTimeText: preview.view.leadTime ? text.leadTime(preview.view.leadTime.days) : null,
    methods: preview.methods
      ? preview.methods.map((entry) =>
          methodDto(entry, reference, limits, format, options.isCompany),
        )
      : null,
    totals: preview.totals
      ? {
          productsText: money(preview.totals.subtotalMinor),
          shippingText:
            preview.totals.shippingMinor === 0 ? text.free : money(preview.totals.shippingMinor),
          shippingFree: preview.totals.shippingMinor === 0,
          codFeeText: preview.totals.codFeeMinor > 0 ? money(preview.totals.codFeeMinor) : null,
          discountText: pointsMinor > 0 ? `−${money(pointsMinor)}` : null,
          ...(coupon && couponMinor > 0
            ? {
                coupon: {
                  label: getMessages().storefront.coupon.discountLine(coupon.code),
                  amountText: `−${money(couponMinor)}`,
                },
              }
            : {}),
          vatText: preview.view.vatExempt ? null : money(preview.totals.taxMinor),
          totalText: money(preview.totals.totalMinor),
          totalMinor: preview.totals.totalMinor,
          ...(applied
            ? {
                voucher: {
                  label: text.voucher.line(applied.lastFour),
                  amountText: `−${money(applied.amountMinor)}`,
                  payableText: money(preview.totals.totalMinor - applied.amountMinor),
                },
              }
            : {}),
        }
      : null,
  };
}
