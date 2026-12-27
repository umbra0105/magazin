import type { LegalFacts } from "../legal/facts";

/** Datele unui magazin necompletat (valorile implicite ale setărilor): tot ce descrie firma lipsește. */
export function emptyLegalFacts(over: Partial<LegalFacts> = {}): LegalFacts {
  return {
    storeName: "",
    company: {
      legalName: "",
      vatId: "",
      tradeRegisterNo: "",
      address: "",
      email: "",
      phone: "",
      iban: "",
      bankName: "",
      isVatPayer: true,
      contactHours: "",
      pickupHours: "",
    },
    countries: ["România"],
    currency: "RON",
    locale: "ro-RO",
    vatRatePercent: 21,
    returnWindowDays: 14,
    cod: { individualMinor: 1_000_000, companyMinor: 500_000 },
    cardProvider: null,
    transfer: null,
    reservationMinutes: 15,
    pickupEnabled: false,
    carrier: null,
    deliveryNotice: "",
    freeShippingThresholdMinor: null,
    guestCheckout: true,
    invoicingProvider: null,
    videoProvider: null,
    vouchers: null,
    loyalty: null,
    retention: {
      contactDays: 365,
      backInStockDays: 90,
      digitalAccessLogDays: 180,
      orderYears: 10,
      guestCartDays: 30,
      sessionDays: 30,
    },
    legal: { anpcUrl: "", salUrl: "" },
    ...over,
  };
}

/** Un magazin cu totul completat și toate opțiunile pornite, cu valori care se recunosc în text. */
export function fullLegalFacts(over: Partial<LegalFacts> = {}): LegalFacts {
  return emptyLegalFacts({
    storeName: "Magazinul Santinelă",
    company: {
      legalName: "Santinelă Comerț",
      vatId: "RO-SANT-001",
      tradeRegisterNo: "J-SANT-002",
      address: "Strada Santinelei 3, Orașul Probă",
      email: "contact@santinela.example",
      phone: "0700 000 111",
      iban: "RO00SANT0000000000000001",
      bankName: "Banca Santinelă",
      isVatPayer: true,
      contactHours: "luni–vineri, dimineața",
      pickupHours: "sâmbăta, la prânz",
    },
    transfer: { workdays: 7 },
    returnWindowDays: 33,
    reservationMinutes: 27,
    cardProvider: "netopia",
    carrier: "wootpro",
    pickupEnabled: true,
    deliveryNotice: "Livrare până la poartă.",
    freeShippingThresholdMinor: 123_400,
    invoicingProvider: "oblio",
    videoProvider: "bunny",
    vouchers: { validityDays: 365, withdrawalDays: 14 },
    loyalty: { expiryMonths: 18 },
    retention: {
      contactDays: 401,
      backInStockDays: 91,
      digitalAccessLogDays: 181,
      orderYears: 11,
      guestCartDays: 31,
      sessionDays: 29,
    },
    legal: {
      anpcUrl: "https://anpc.santinela.example",
      salUrl: "https://sal.santinela.example",
    },
    ...over,
  });
}
