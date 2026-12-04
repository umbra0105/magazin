import type { FeatureKey } from "../features/registry";
import type { SettingGroupName, SettingGroupValue } from "../settings/registry";
import { formatCompanyAddress } from "../shipping/pickup-address";
import { VOUCHER_WITHDRAWAL_DAYS } from "../vouchers/voucher-purchase";

/**
 * Datele din care se compun ciornele paginilor legale (Faza 16d). Vin DOAR din setări, din flag-uri și din regulile
 * aplicației; nimic despre magazin nu e scris în șabloane. Instantaneul se păstrează pe ciornă, ca administrarea să vadă
 * când datele s-au schimbat de la ultima generare.
 */
export interface LegalFacts {
  storeName: string;
  company: {
    legalName: string;
    vatId: string;
    tradeRegisterNo: string;
    address: string;
    email: string;
    phone: string;
    iban: string;
    bankName: string;
    isVatPayer: boolean;
    contactHours: string;
    pickupHours: string;
  };
  countries: string[];
  currency: string;
  locale: string;
  vatRatePercent: number;
  returnWindowDays: number;
  cod: { individualMinor: number; companyMinor: number };
  /** `null` când nu există un furnizor de card activ (cel de probă nu se numește). */
  cardProvider: "netopia" | "euplatesc" | null;
  /** Transferul bancar se oferă doar cu IBAN completat. */
  transfer: { workdays: number } | null;
  reservationMinutes: number;
  pickupEnabled: boolean;
  carrier: "wootpro" | "sameday" | null;
  deliveryNotice: string;
  freeShippingThresholdMinor: number | null;
  guestCheckout: boolean;
  invoicingProvider: "smartbill" | null;
  videoProvider: "bunny" | null;
  vouchers: { validityDays: number; withdrawalDays: number } | null;
  loyalty: { expiryMonths: number } | null;
  retention: {
    contactDays: number;
    backInStockDays: number;
    digitalAccessLogDays: number;
    orderYears: number;
    guestCartDays: number;
    sessionDays: number;
  };
  legal: { anpcUrl: string; salUrl: string; odrUrl: string };
}

export interface LegalFactsSources {
  settings: { getGroup<G extends SettingGroupName>(group: G): Promise<SettingGroupValue<G>> };
  flags: { isEnabled(key: FeatureKey): Promise<boolean> };
  /** Codul furnizorului de card activ și configurat, sau `null`. */
  cardProvider: () => Promise<string | null>;
}

const oneOf = <T extends string>(value: string | null, allowed: readonly T[]): T | null =>
  allowed.find((candidate) => candidate === value) ?? null;

export async function readLegalFacts(sources: LegalFactsSources): Promise<LegalFacts> {
  const { settings, flags } = sources;
  const [general, company, regional, tax, returns, payment, inventory, checkout, shipping] =
    await Promise.all([
      settings.getGroup("general"),
      settings.getGroup("company"),
      settings.getGroup("regional"),
      settings.getGroup("tax"),
      settings.getGroup("returns"),
      settings.getGroup("payment"),
      settings.getGroup("inventory"),
      settings.getGroup("checkout"),
      settings.getGroup("shipping"),
    ]);
  const [invoicing, digital, vouchers, loyalty, contact, account, cart, auth, legal, card] =
    await Promise.all([
      settings.getGroup("invoicing"),
      settings.getGroup("digital"),
      settings.getGroup("vouchers"),
      settings.getGroup("loyalty"),
      settings.getGroup("contact"),
      settings.getGroup("account"),
      settings.getGroup("cart"),
      settings.getGroup("auth"),
      settings.getGroup("legal"),
      sources.cardProvider(),
    ]);
  const [vouchersOn, loyaltyOn] = await Promise.all([
    flags.isEnabled("vouchers"),
    flags.isEnabled("loyalty"),
  ]);
  const regions = new Intl.DisplayNames([regional.locale], { type: "region" });
  const { address } = company;
  return {
    storeName: general.storeName.trim(),
    company: {
      legalName: company.legalName.trim(),
      vatId: company.vatId.trim(),
      tradeRegisterNo: company.tradeRegisterNo.trim(),
      address:
        address.street.trim() !== "" && address.city.trim() !== ""
          ? formatCompanyAddress(address)
          : "",
      email: company.email.trim(),
      phone: company.phone.trim(),
      iban: company.iban.trim(),
      bankName: company.bankName.trim(),
      isVatPayer: company.isVatPayer,
      contactHours: company.contactHours.trim(),
      pickupHours: company.pickupHours.trim(),
    },
    countries: regional.allowedCountries.map((code) => regions.of(code) ?? code),
    currency: regional.currency,
    locale: regional.locale,
    vatRatePercent: tax.standardRate,
    returnWindowDays: returns.windowDays,
    cod: {
      individualMinor: payment.codMaxAmountIndividual,
      companyMinor: payment.codMaxAmountCompany,
    },
    cardProvider: oneOf(card, ["netopia", "euplatesc"]),
    transfer:
      company.iban.trim() !== "" ? { workdays: inventory.transferReservationWorkdays } : null,
    reservationMinutes: inventory.reservationMinutes,
    pickupEnabled: shipping.pickupEnabled,
    carrier: oneOf(shipping.carrier, ["wootpro", "sameday"]),
    deliveryNotice: shipping.groundLevelNotice.trim(),
    freeShippingThresholdMinor: checkout.freeShippingThreshold,
    guestCheckout: checkout.guestCheckoutEnabled,
    invoicingProvider: oneOf(invoicing.provider, ["smartbill"]),
    videoProvider: oneOf(digital.videoProvider, ["bunny"]),
    vouchers:
      vouchersOn && vouchers.taxMode !== null
        ? { validityDays: vouchers.validityDays, withdrawalDays: VOUCHER_WITHDRAWAL_DAYS }
        : null,
    loyalty: loyaltyOn && loyalty.enabled ? { expiryMonths: loyalty.expiryMonths } : null,
    retention: {
      contactDays: contact.retentionDays,
      backInStockDays: inventory.backInStockRetentionDays,
      digitalAccessLogDays: digital.accessLogRetentionDays,
      orderYears: account.orderRetentionYears,
      guestCartDays: cart.guestCartDays,
      sessionDays: auth.customerSessionDays,
    },
    legal: {
      anpcUrl: legal.anpcUrl.trim(),
      salUrl: legal.salUrl.trim(),
      odrUrl: legal.odrUrl.trim(),
    },
  };
}
