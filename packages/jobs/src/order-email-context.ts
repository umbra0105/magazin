import {
  CONTACT_EMAIL_TEMPLATE,
  WITHDRAWAL_ACK_TEMPLATE,
  WITHDRAWAL_INTERNAL_TEMPLATE,
  LATE_REPORT_TEMPLATE,
  SALES_REPORT_TEMPLATE,
  listLateShipments,
  readLateSettings,
  resolveReportPeriod,
  salesSummary,
  scheduledReportRecipient,
  STOCK_SYNC_ALERT_TEMPLATE,
  BACKUP_ALERT_TEMPLATE,
  DRIVE_ALERT_TEMPLATE,
  isBackupAlertRecipient,
  formatCompanyAddress,
  getOrderSummary,
  isInvoiceAlertRecipient,
  isStockAlertRecipient,
  INVOICE_ALERT_TEMPLATE,
  LOYALTY_WARNING_TEMPLATE,
  ABANDONED_CART_TEMPLATES,
  NEWSLETTER_CONFIRM_TEMPLATE,
  NEWSLETTER_WELCOME_TEMPLATE,
  REVIEW_REQUEST_TEMPLATE,
  prepareAbandonedCartEmail,
  prepareNewsletterConfirmEmail,
  prepareNewsletterWelcomeEmail,
  prepareReviewRequestEmail,
  formatVoucherCode,
  readLoyaltySettings,
  voucherLastFour,
  issueRetryTokenFor,
  type DispatchRow,
  type Db,
  type OrderSummary,
} from "@ecom/core";
import { formatQuantityWithUnit, quantityFromTicks, storeMoneyText } from "@ecom/shared";
import { GUARANTEE_EU_URL, GUARANTEE_PATH } from "@ecom/shared/legal";
import {
  SHIPPING_TEXT_KEYS,
  shippingDisplayName,
  shippingTextsRo,
} from "@ecom/shared/shipping-texts-ro";
import type {
  MerchantModel,
  OrderEmailModel,
  TemplateContext,
  TemplateDefinition,
} from "@ecom/emails";
import { emailTexts, templateDefinition, type EmailTextKey, type EmailTexts } from "@ecom/emails";

/**
 * Construiește contextul unui email de comandă din baza de date, în momentul trimiterii (nu al punerii în coadă): datele
 * personale nu stau în coadă, iar emailul reflectă starea de acum a comenzii. Ridicarea personală folosește DOAR adresa
 * magazinului salvată în snapshot (`OrderSummary.shipping.pickupAddressText`), niciodată rândul `Address` de tip shipping, care
 * e adresa CLIENTULUI (decizia 2026-11-19, punctul e).
 */
export interface StoreEmailSettings {
  storeName: string;
  currency: string;
  locale: string;
  timeZone: string;
  company: {
    legalName: string;
    vatId: string;
    tradeRegisterNo: string;
    address: {
      street: string;
      city: string;
      county: string;
      postalCode: string;
      country: string;
    };
    email: string;
    phone: string;
    iban: string;
    bankName: string;
  };
  legal: { anpcUrl: string; salUrl: string };
}

export interface OrderEmailContextEnv {
  db: Db;
  appUrl: string;
  /** `APP_KEY`: semnează linkul de dezabonare din cererea de recenzie. Fără ea, acel email se omite. */
  appKey?: string;
  now: () => Date;
  store: StoreEmailSettings;
  /** Textele publicate de administrator (emailurile și numele transporturilor). */
  texts?: Readonly<Record<string, string>>;
}

export type OrderEmailContextResult =
  | {
      kind: "ready";
      definition: TemplateDefinition;
      to: string;
      context: TemplateContext;
      /** Antete suplimentare ale mesajului (dezabonarea cu un click la emailurile de marketing). */
      headers?: Record<string, string>;
    }
  | { kind: "skip"; reason: string };

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};

const origin = (appUrl: string): string => new URL(appUrl).origin;

const METHOD_LABELS: Record<string, EmailTextKey> = {
  cod: "email.ctx.paymentCod",
  bank_transfer: "email.ctx.paymentBankTransfer",
  card: "email.ctx.paymentCard",
  voucher: "email.ctx.paymentVoucher",
};

const methodLabel = (t: EmailTexts, method: string): string => {
  const key = METHOD_LABELS[method];
  return key ? t(key) : method;
};

/** Numele transportului, exact cum îl vede clientul în magazin. */
const transportName = (
  shipping: OrderSummary["shipping"],
  texts: Readonly<Record<string, string>>,
): string =>
  shippingDisplayName(shipping, {
    pickup: texts[SHIPPING_TEXT_KEYS.pickup] || shippingTextsRo.pickup,
    offerPallet: texts[SHIPPING_TEXT_KEYS.offerPallet] || shippingTextsRo.offerPallet,
  });

export function formatMoney(minor: number, currency: string, locale: string): string {
  return storeMoneyText(
    new Intl.NumberFormat(locale, { style: "currency", currency }).format(minor / 100),
    currency,
  );
}

export function formatDateTime(date: Date, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "full",
    timeStyle: "short",
    timeZone,
  }).format(date);
}

/** «10%» sau «12,5%» din puncte de bază. */
const percentText = (bps: number, locale: string): string =>
  `${new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(bps / 100)}%`;

export function merchantOf(store: StoreEmailSettings): MerchantModel {
  return {
    name: store.storeName,
    legalName: store.company.legalName,
    vatId: store.company.vatId,
    tradeRegisterNo: store.company.tradeRegisterNo,
    address:
      store.company.address.street.trim() !== "" || store.company.address.city.trim() !== ""
        ? formatCompanyAddress(store.company.address)
        : "",
    phone: store.company.phone,
    email: store.company.email,
    iban: store.company.iban,
    bankName: store.company.bankName,
  };
}

function orderModelOf(
  summary: OrderSummary,
  store: StoreEmailSettings,
  texts: Readonly<Record<string, string>>,
): OrderEmailModel {
  const t = emailTexts(texts);
  const points = (count: number): string => t.count("point", count);
  const daysText = (days: number): string => t.count("day", days);
  const money = (minor: number) => formatMoney(minor, store.currency, store.locale);
  const pickup = summary.shipping.kind === "pickup";
  // transport paletizat (decizia 2026-11-22): rambursul rămâne, dar transportatorul nu acceptă numerar
  const pallet = summary.shipping.kind === "pallet";
  const method = (
    ["cod", "bank_transfer", "card", "voucher"].includes(summary.paymentMethod)
      ? summary.paymentMethod
      : "cod"
  ) as "cod" | "bank_transfer" | "card" | "voucher";
  const hasOnOrder = summary.lines.some((line) => line.stockState === "on_order");
  // comandă doar cu produse digitale: fără livrare și fără adresă de livrare (Faza 14b)
  const digitalOnly = summary.shipping.kind === "digital";
  const term = summary.longestLeadTimeDays;
  const estimated = summary.shipping.estimatedDays;
  const pointsDiscountMinor =
    (summary.totals.discountMinor ?? 0) - (summary.coupon?.discountMinor ?? 0);
  return {
    number: summary.number,
    ...(summary.loyalty
      ? {
          loyalty: {
            pointsUsed: summary.loyalty.pointsUsed > 0 ? points(summary.loyalty.pointsUsed) : null,
            pointsToEarn:
              summary.loyalty.pointsToEarn > 0 ? points(summary.loyalty.pointsToEarn) : null,
          },
        }
      : {}),
    placedAt: formatDateTime(summary.placedAt, store.locale, store.timeZone),
    lines: summary.lines.map((line) => ({
      title: line.title,
      detail: line.variantTitle,
      quantity: formatQuantityWithUnit(
        quantityFromTicks(BigInt(line.quantityTicks)),
        line.unitSymbol,
      ),
      amount: money(line.lineTotalMinor),
    })),
    totals: {
      products: money(summary.totals.subtotalMinor),
      shipping:
        summary.totals.shippingMinor === 0
          ? t("email.ctx.shippingFree")
          : money(summary.totals.shippingMinor),
      codFee: summary.totals.codFeeMinor > 0 ? money(summary.totals.codFeeMinor) : null,
      ...(summary.coupon && summary.coupon.discountMinor > 0
        ? {
            couponDiscount: {
              label: t("email.ctx.couponLine", { cod: summary.coupon.code }),
              value: money(-summary.coupon.discountMinor),
            },
          }
        : {}),
      // din reducerea de pe linii, punctele sunt restul după cupon
      ...(pointsDiscountMinor > 0 ? { pointsDiscount: money(-pointsDiscountMinor) } : {}),
      vat: summary.totals.taxMinor > 0 ? money(summary.totals.taxMinor) : null,
      total: money(summary.totals.totalMinor),
      ...(summary.voucher
        ? {
            voucher: {
              label: t("email.ctx.voucherLine", { cifre: summary.voucher.lastFour }),
              amount: money(-summary.voucher.amountMinor),
              payable: money(summary.voucher.payableMinor),
              remaining: money(summary.voucher.remainingMinor),
            },
          }
        : {}),
    },
    payment: {
      method,
      methodLabel:
        pickup && method === "cod" ? t("email.ctx.paymentCodPickup") : methodLabel(t, method),
      note:
        method === "cod"
          ? t(
              pickup
                ? "email.ctx.noteCodPickup"
                : pallet
                  ? "email.ctx.noteCodPallet"
                  : "email.ctx.noteCod",
            )
          : null,
    },
    delivery: digitalOnly
      ? {
          kind: "digital",
          heading: t("email.ctx.headingDigital"),
          text: t(
            summary.giftVoucherOnly ? "email.ctx.deliveryGiftVoucher" : "email.ctx.deliveryDigital",
          ),
          termText: null,
        }
      : pickup
        ? {
            kind: "pickup",
            heading: t("email.ctx.headingPickup", {
              transport: transportName(summary.shipping, texts),
            }),
            // adresa MAGAZINULUI din snapshot; fără ea, doar eticheta (niciodată adresa clientului)
            text: summary.shipping.pickupAddressText ?? t("email.ctx.pickupNoAddress"),
            termText: null,
            // programul de ridicare, doar când e completat în setări (se citește la trimitere, nu din snapshot)
            pickupHoursText: summary.shipping.pickupHoursText,
          }
        : {
            kind: "courier",
            heading: t("email.ctx.headingCourier"),
            // comenzile mai vechi, fără numele transportului în snapshot, nu primesc rândul
            transport: transportName(summary.shipping, texts) || null,
            text: summary.destination
              ? `${summary.destination.localityName}, ${summary.destination.countyName}`
              : t("email.ctx.noDestination"),
            termText:
              term !== null
                ? t("email.ctx.termLongest", { zile: daysText(term) })
                : estimated !== null && estimated > 0
                  ? t("email.ctx.term", { zile: daysText(estimated) })
                  : null,
          },
    hasOnOrderLines: hasOnOrder,
    digital: summary.digital
      ? { consentText: summary.digital.consentText, accessRule: summary.digital.accessRule }
      : null,
  };
}

const REASON_AUTO: Record<string, EmailTextKey> = {
  bank_transfer: "email.ctx.cancelAutoBankTransfer",
  card: "email.ctx.cancelAutoCard",
  cod: "email.ctx.cancelAutoCod",
};

/** Șabloanele în care `{{total}}` înseamnă banii de plătit sau plătiți. */
const MONEY_TEMPLATES: ReadonlySet<string> = new Set([
  "order.proforma",
  "order.payment_received",
  "order.payment_failed",
]);

/** Ce are de verificat echipa la o declarație de retragere, în cuvinte. */
function withdrawalCheckText(statement: {
  orderMatch: string;
  deadline: string;
  hasException: boolean;
}): string {
  const notes: string[] = [];
  if (statement.orderMatch === "not_found") notes.push("comanda negăsită");
  if (statement.orderMatch === "email_mismatch") notes.push("emailul diferă de cel al comenzii");
  if (statement.deadline === "expired") notes.push("termenul de retragere pare depășit");
  if (statement.hasException) notes.push("comandă cu conținut digital sau voucher");
  return notes.length === 0 ? "Comandă găsită, în termen" : notes.join("; ");
}

/** Contextul emailurilor de voucher: voucherul și destinatarul se REVERIFICĂ la trimitere. */
async function voucherEmailContext(
  env: OrderEmailContextEnv,
  dispatch: DispatchRow,
  definition: TemplateDefinition,
): Promise<OrderEmailContextResult> {
  const store = env.store;
  const data = asRecord(dispatch.data);
  const voucherId = typeof data["voucherId"] === "string" ? data["voucherId"] : "";
  const voucher = voucherId
    ? await env.db.voucher.findUnique({
        where: { id: voucherId },
        select: {
          code: true,
          status: true,
          initialValueMinor: true,
          balanceMinor: true,
          expiresAt: true,
          issuedToEmail: true,
          message: true,
          purchasedOrderId: true,
        },
      })
    : null;
  if (!voucher) return { kind: "skip", reason: "voucherul nu mai există" };
  if (voucher.status === "cancelled") return { kind: "skip", reason: "voucherul a fost anulat" };
  const recipient = dispatch.recipient.trim().toLowerCase();
  const order = dispatch.orderId
    ? await env.db.order.findUnique({
        where: { id: dispatch.orderId },
        select: { number: true, email: true },
      })
    : null;
  const holder = voucher.issuedToEmail?.trim().toLowerCase() ?? null;
  if (dispatch.template === "voucher.purchased") {
    if (!order || order.email.trim().toLowerCase() !== recipient) {
      return { kind: "skip", reason: "destinatarul nu mai e cumpărătorul comenzii" };
    }
  } else if (holder !== recipient) {
    return { kind: "skip", reason: "destinatarul nu mai e cel al voucherului" };
  }
  if (
    dispatch.template === "voucher.expiring" &&
    (voucher.status !== "active" ||
      voucher.balanceMinor <= 0 ||
      voucher.expiresAt.getTime() <= env.now().getTime())
  ) {
    return { kind: "skip", reason: "voucherul nu mai are sold de expirat" };
  }
  const money = (minor: number) => formatMoney(minor, store.currency, store.locale);
  const base = origin(env.appUrl);
  const vars: Record<string, string> = {
    magazin: store.storeName,
    valoare: money(voucher.initialValueMinor),
    sold: money(voucher.balanceMinor),
    dataExpirare: new Intl.DateTimeFormat(store.locale, {
      dateStyle: "long",
      timeZone: store.timeZone,
    }).format(voucher.expiresAt),
    link: `${base}/`,
  };
  if (dispatch.template === "voucher.received") {
    // codul întreg doar către destinatar; trimiterea îl scoate și din orice eroare păstrată
    vars["cod"] = formatVoucherCode(voucher.code);
    vars["codFaraSeparatori"] = voucher.code;
    vars["mesaj"] = voucher.message ?? "";
  } else {
    vars["codMascat"] = `…${voucherLastFour(voucher.code)}`;
  }
  if (dispatch.template === "voucher.purchased") {
    vars["numar"] = order?.number ?? "";
    vars["destinatar"] = voucher.issuedToEmail ?? "";
    vars["link"] = `${base}/comanda/urmarire`;
  }
  return {
    kind: "ready",
    definition,
    to: dispatch.recipient,
    context: { vars, merchant: merchantOf(store), legal: store.legal, order: null },
  };
}

export async function buildOrderEmailContext(
  env: OrderEmailContextEnv,
  dispatch: DispatchRow,
): Promise<OrderEmailContextResult> {
  const definition = templateDefinition(dispatch.template);
  if (!definition) return { kind: "skip", reason: "șablon necunoscut" };
  const store = env.store;
  const data = asRecord(dispatch.data);
  const base = origin(env.appUrl);
  const money = (minor: number) => formatMoney(minor, store.currency, store.locale);
  const merchant = merchantOf(store);
  const legal = store.legal;
  const texts = env.texts ?? {};
  const t = emailTexts(texts);

  // avertizarea de expirare a punctelor (Faza 15b): fără comandă; se reverifică lotul și destinatarul la trimitere
  if (dispatch.template === LOYALTY_WARNING_TEMPLATE) {
    const lotId = typeof data["lotId"] === "string" ? data["lotId"] : "";
    const lot = lotId
      ? await env.db.loyaltyLot.findUnique({
          where: { id: lotId },
          select: {
            remaining: true,
            expiresAt: true,
            account: { select: { customer: { select: { email: true, anonymizedAt: true } } } },
          },
        })
      : null;
    const customer = lot?.account.customer;
    if (!lot || lot.remaining <= 0 || lot.expiresAt.getTime() <= env.now().getTime()) {
      return { kind: "skip", reason: "punctele nu mai sunt de expirat" };
    }
    if (
      !customer ||
      customer.anonymizedAt !== null ||
      customer.email.trim().toLowerCase() !== dispatch.recipient
    ) {
      return { kind: "skip", reason: "destinatarul nu mai e titularul punctelor" };
    }
    const { pointValue } = await readLoyaltySettings(env.db);
    return {
      kind: "ready",
      definition,
      to: dispatch.recipient,
      context: {
        vars: {
          magazin: store.storeName,
          puncte: t.count("point", lot.remaining),
          valoare: money(lot.remaining * pointValue),
          dataExpirare: new Intl.DateTimeFormat(store.locale, {
            dateStyle: "long",
            timeZone: store.timeZone,
          }).format(lot.expiresAt),
          link: `${base}/cont/puncte`,
        },
        merchant,
        legal,
        order: null,
      },
    };
  }

  // newsletterul (Faza 17c): totul se reverifică la trimitere (funcția, starea abonatului, destinatarul, cuponul)
  if (
    dispatch.template === NEWSLETTER_CONFIRM_TEMPLATE ||
    dispatch.template === NEWSLETTER_WELCOME_TEMPLATE
  ) {
    if (!env.appKey) return { kind: "skip", reason: "cheia aplicației lipsește" };
    const input = {
      subscriberId: typeof data["subscriberId"] === "string" ? data["subscriberId"] : "",
      recipient: dispatch.recipient,
      appKey: env.appKey,
      appUrl: env.appUrl,
      now: env.now(),
    };
    if (dispatch.template === NEWSLETTER_CONFIRM_TEMPLATE) {
      const prepared = await prepareNewsletterConfirmEmail(env.db, input);
      if (prepared.kind === "skip") return prepared;
      return {
        kind: "ready",
        definition,
        to: prepared.to,
        context: {
          vars: { magazin: store.storeName, ...prepared.vars },
          merchant,
          legal,
          order: null,
        },
      };
    }
    const prepared = await prepareNewsletterWelcomeEmail(env.db, input);
    if (prepared.kind === "skip") return prepared;
    return {
      kind: "ready",
      definition,
      to: prepared.to,
      headers: prepared.headers,
      context: {
        vars: {
          magazin: store.storeName,
          // codul intră doar în corpul emailului (nu e variabilă declarată a șablonului)
          cod: prepared.code,
          reducere: percentText(prepared.percentBps, store.locale),
          dataExpirare: new Intl.DateTimeFormat(store.locale, {
            dateStyle: "long",
            timeZone: store.timeZone,
          }).format(prepared.endsAt),
          minim: prepared.minSubtotalMinor === null ? "" : money(prepared.minSubtotalMinor),
          link: `${base}/`,
          dezabonare: prepared.unsubscribeLink,
        },
        merchant,
        legal,
        order: null,
      },
    };
  }

  // mementourile de coș abandonat (Faza 17c): totul se reverifică la trimitere (funcția, acordul, coșul, comanda, produsele)
  if ((ABANDONED_CART_TEMPLATES as readonly string[]).includes(dispatch.template)) {
    if (!env.appKey) return { kind: "skip", reason: "cheia aplicației lipsește" };
    const prepared = await prepareAbandonedCartEmail(env.db, {
      reminderId: typeof data["reminderId"] === "string" ? data["reminderId"] : "",
      recipient: dispatch.recipient,
      appKey: env.appKey,
      appUrl: env.appUrl,
      now: env.now(),
    });
    if (prepared.kind === "skip") return prepared;
    // pasul din rând trebuie să fie cel al șablonului cerut (un rând de memento nu poate trimite alt pas decât al lui)
    if (dispatch.template !== ABANDONED_CART_TEMPLATES[prepared.step - 1]) {
      return { kind: "skip", reason: "șablonul nu corespunde pasului" };
    }
    return {
      kind: "ready",
      definition,
      to: prepared.to,
      headers: prepared.headers,
      context: {
        vars: { magazin: store.storeName, ...prepared.vars },
        merchant,
        legal,
        order: null,
      },
    };
  }

  // cererea de recenzie (Faza 17b): totul se reverifică la trimitere (funcția, dezabonarea, contul, comanda, produsele evaluate)
  if (dispatch.template === REVIEW_REQUEST_TEMPLATE) {
    if (!env.appKey) return { kind: "skip", reason: "cheia aplicației lipsește" };
    const orderId = typeof data["orderId"] === "string" ? data["orderId"] : "";
    const prepared = await prepareReviewRequestEmail(env.db, {
      orderId,
      recipient: dispatch.recipient,
      appKey: env.appKey,
      appUrl: env.appUrl,
      now: env.now(),
    });
    if (prepared.kind === "skip") return prepared;
    return {
      kind: "ready",
      definition,
      to: prepared.to,
      context: {
        vars: { magazin: store.storeName, ...prepared.vars },
        merchant,
        legal,
        order: null,
      },
    };
  }

  // voucherele cadou (Faza 15c): codul se citește din voucher abia acum; datele din coadă au doar id-ul lui
  if (
    dispatch.template === "voucher.received" ||
    dispatch.template === "voucher.purchased" ||
    dispatch.template === "voucher.expiring"
  ) {
    return voucherEmailContext(env, dispatch, definition);
  }

  // declarația de retragere: conținutul se citește din declarație la trimitere; coada ține doar identificatorul
  if (
    dispatch.template === WITHDRAWAL_ACK_TEMPLATE ||
    dispatch.template === WITHDRAWAL_INTERNAL_TEMPLATE
  ) {
    const id = typeof data["withdrawalId"] === "string" ? data["withdrawalId"] : "";
    const statement = id ? await env.db.withdrawalStatement.findUnique({ where: { id } }) : null;
    if (!statement) return { kind: "skip", reason: "declarația de retragere nu există" };
    const internal = dispatch.template === WITHDRAWAL_INTERNAL_TEMPLATE;
    return {
      kind: "ready",
      definition,
      to: dispatch.recipient,
      context: {
        vars: {
          magazin: store.storeName,
          numar: String(statement.number),
          nume: statement.name,
          email: statement.email,
          comanda: statement.orderRef,
          ...(internal
            ? {
                stare: withdrawalCheckText(statement),
                linkAdmin: `${base}/admin/comenzi/retrageri/${statement.id}`,
              }
            : {
                produse: statement.items
                  ? statement.items
                      .split("\n")
                      .filter((row) => row.trim() !== "")
                      .join("; ")
                  : "Toată comanda (nu au fost indicate produse)",
                dataOra: formatDateTime(statement.submittedAt, store.locale, store.timeZone),
              }),
        },
        merchant,
        legal,
        order: null,
      },
    };
  }

  // --- notificări interne fără comandă (nu se citește nicio comandă) ---
  if (!dispatch.orderId) {
    // mesajul de contact: conținutul se citește abia acum, deci nu rămâne în coadă după ștergerea mesajului
    if (dispatch.template === CONTACT_EMAIL_TEMPLATE) {
      const id = typeof data["contactMessageId"] === "string" ? data["contactMessageId"] : "";
      const message = id
        ? await env.db.contactMessage.findUnique({
            where: { id },
            select: { name: true, email: true, message: true, status: true },
          })
        : null;
      if (!message || message.status === "spam") {
        return { kind: "skip", reason: "mesajul de contact nu mai există sau e marcat spam" };
      }
      return {
        kind: "ready",
        definition,
        to: dispatch.recipient,
        context: {
          vars: {
            magazin: store.storeName,
            nume: message.name,
            email: message.email,
            mesaj: message.message,
            linkAdmin: `${base}/admin/continut/mesaje/${id}`,
          },
          merchant,
          legal,
          order: null,
        },
      };
    }
    // rapoartele programate (Faza 20a): destinatarul se REVERIFICĂ la trimitere; cifrele se calculează ACUM, cu permisiunile lui
    if (dispatch.template === SALES_REPORT_TEMPLATE || dispatch.template === LATE_REPORT_TEMPLATE) {
      const recipient = await scheduledReportRecipient(env.db, dispatch);
      if (!recipient) {
        return { kind: "skip", reason: "destinatarul nu mai are drept la raportul programat" };
      }
      const vars: Record<string, string> = { magazin: store.storeName };
      if (dispatch.template === SALES_REPORT_TEMPLATE) {
        const from = typeof data["from"] === "string" ? data["from"] : "";
        const to = typeof data["to"] === "string" ? data["to"] : "";
        const period = resolveReportPeriod({ from, to }, store.timeZone, env.now());
        const { current } = await salesSummary(env.db, recipient, period, store.timeZone);
        if (current.sales === undefined || current.collected === undefined) {
          return { kind: "skip", reason: "destinatarul nu mai poate vedea sumele raportului" };
        }
        vars["perioada"] = `${period.firstDay} – ${period.lastDay}`;
        vars["comenzi"] = String(current.orders);
        vars["vanzari"] = money(current.sales);
        vars["incasat"] = money(current.collected);
        vars["linkAdmin"] =
          `${base}/admin/rapoarte/vanzari?de=${period.firstDay}&pana=${period.lastDay}`;
      } else {
        const rows = await listLateShipments(
          env.db,
          recipient,
          await readLateSettings(env.db),
          env.now(),
        );
        if (rows.length === 0) return { kind: "skip", reason: "nu mai există colete întârziate" };
        vars["total"] = String(rows.length);
        vars["neridicate"] = String(rows.filter((r) => r.kind === "not_picked_up").length);
        vars["nelivrate"] = String(rows.filter((r) => r.kind === "not_delivered").length);
        vars["linkAdmin"] = `${base}/admin/rapoarte/colete-intarziate`;
      }
      return {
        kind: "ready",
        definition,
        to: dispatch.recipient,
        context: { vars, merchant, legal, order: null },
      };
    }
    // alerta de stoc: destinatarul se REVERIFICĂ la trimitere (rol retras, email schimbat în neverificat între timp)
    if (dispatch.template === STOCK_SYNC_ALERT_TEMPLATE) {
      if (!(await isStockAlertRecipient(env.db, dispatch.recipient))) {
        return { kind: "skip", reason: "destinatarul nu mai are drept la alerta de stoc" };
      }
      const takenAt = typeof data["takenAt"] === "string" ? new Date(data["takenAt"]) : null;
      return {
        kind: "ready",
        definition,
        to: dispatch.recipient,
        context: {
          vars: {
            magazin: store.storeName,
            ultima:
              takenAt && !Number.isNaN(takenAt.getTime())
                ? formatDateTime(takenAt, store.locale, store.timeZone)
                : "niciodată",
            linkAdmin: `${base}/admin/produse/stoc`,
          },
          merchant,
          legal,
          order: null,
        },
      };
    }
    // copia din Google Drive (mini-faza copii-si-email): aceiași destinatari, reverificați la trimitere
    if (dispatch.template === DRIVE_ALERT_TEMPLATE) {
      if (!(await isBackupAlertRecipient(env.db, dispatch.recipient))) {
        return { kind: "skip", reason: "destinatarul nu mai are drept la alerta de copie" };
      }
      const last =
        typeof data["lastSuccessAt"] === "string" ? new Date(data["lastSuccessAt"]) : null;
      return {
        kind: "ready",
        definition,
        to: dispatch.recipient,
        context: {
          vars: {
            magazin: store.storeName,
            problema:
              data["problem"] === "space_low"
                ? "Contul Google Drive e aproape plin (sub 10% spațiu liber). Fotografiile nu se șterg ca să se facă loc: eliberează spațiu în contul Google."
                : data["problem"] === "overdue"
                  ? "Nicio copie nu a mai ajuns în Google Drive de peste 36 de ore."
                  : "Ultima trimitere în Google Drive a eșuat.",
            ultima:
              last && !Number.isNaN(last.getTime())
                ? formatDateTime(last, store.locale, store.timeZone)
                : "niciodată",
            linkAdmin: `${base}/admin`,
          },
          merchant,
          legal,
          order: null,
        },
      };
    }
    // copia de siguranță zilnică (mini-faza alerta-copie): aceiași destinatari ca alerta de stoc, reverificați la trimitere
    if (dispatch.template === BACKUP_ALERT_TEMPLATE) {
      if (!(await isBackupAlertRecipient(env.db, dispatch.recipient))) {
        return { kind: "skip", reason: "destinatarul nu mai are drept la alerta de copie" };
      }
      const last =
        typeof data["lastSuccessAt"] === "string" ? new Date(data["lastSuccessAt"]) : null;
      return {
        kind: "ready",
        definition,
        to: dispatch.recipient,
        context: {
          vars: {
            magazin: store.storeName,
            problema:
              data["problem"] === "failed"
                ? "Ultima copie de siguranță programată a eșuat."
                : "Nicio copie de siguranță programată nu a reușit de peste 26 de ore.",
            ultima:
              last && !Number.isNaN(last.getTime())
                ? formatDateTime(last, store.locale, store.timeZone)
                : "niciodată",
            linkAdmin: `${base}/admin`,
          },
          merchant,
          legal,
          order: null,
        },
      };
    }
    return {
      kind: "ready",
      definition,
      to: dispatch.recipient,
      context: {
        vars: { magazin: store.storeName, linkAdmin: `${base}/admin/produse/stoc` },
        merchant,
        legal,
        order: null,
      },
    };
  }

  // alerta de facturare: destinatarul se REVERIFICĂ la trimitere (rol retras, email schimbat între timp)
  if (dispatch.template === INVOICE_ALERT_TEMPLATE) {
    if (!(await isInvoiceAlertRecipient(env.db, dispatch.recipient))) {
      return { kind: "skip", reason: "destinatarul nu mai are drept la alerta de facturare" };
    }
  }
  const order = await env.db.order.findUnique({
    where: { id: dispatch.orderId },
    select: {
      id: true,
      email: true,
      paymentRetryDeadlineAt: true,
      reservationExpiresAt: true,
      installationNote: true,
      addresses: { where: { kind: "billing" }, select: { fullName: true } },
    },
  });
  if (!order) return { kind: "skip", reason: "comanda nu mai există" };
  const summary = await getOrderSummary(env.db, order.id);
  if (!summary) return { kind: "skip", reason: "comanda nu mai există" };

  const client = order.addresses[0]?.fullName ?? "";
  const vars: Record<string, string> = {
    magazin: store.storeName,
    client,
    numar: summary.number,
    // unde emailul cere sau confirmă bani, suma e cea de plată (totalul fără voucher)
    total: money(
      MONEY_TEMPLATES.has(dispatch.template)
        ? (summary.voucher?.payableMinor ?? summary.totals.totalMinor)
        : summary.totals.totalMinor,
    ),
    link: `${base}/comanda/urmarire`,
    metodaPlata: methodLabel(t, summary.paymentMethod),
    linkAdmin: `${base}/admin/comenzi/${order.id}`,
    nota: order.installationNote?.trim() || "nespecificate",
  };

  switch (dispatch.template) {
    case "order.payment_received":
      // o comandă acoperită integral de voucher nu are bani de confirmat
      if (summary.paymentMethod === "voucher") {
        return { kind: "skip", reason: "comanda a fost plătită integral cu voucher" };
      }
      break;
    case "voucher.forfeited":
      vars["suma"] = typeof data["amountMinor"] === "number" ? money(data["amountMinor"]) : "";
      break;
    case "digital.ready": {
      // doar numele produselor (niciodată jetoane sau chei); linkul duce în cont, nu la conținut
      const granted = await env.db.digitalEntitlement.findMany({
        where: { orderId: order.id, revokedAt: null },
        orderBy: { grantedAt: "asc" },
        select: { product: { select: { title: true } } },
      });
      vars["produse"] = granted.map((g) => g.product.title).join(", ");
      vars["link"] = `${base}/cont/produsele-mele`;
      break;
    }
    case "order.proforma":
      vars["termen"] = order.reservationExpiresAt
        ? formatDateTime(order.reservationExpiresAt, store.locale, store.timeZone)
        : "";
      break;
    case "order.payment_failed": {
      try {
        const issued = await issueRetryTokenFor({ db: env.db, now: env.now }, order.id);
        vars["linkPlata"] = `${base}/comanda/plateste/${issued.token}`;
        vars["termen"] = formatDateTime(issued.expiresAt, store.locale, store.timeZone);
      } catch {
        // fereastra de reîncercare a expirat sau comanda nu mai așteaptă plata: un email cu link mort ar induce în eroare
        return { kind: "skip", reason: "plata nu mai poate fi reîncercată" };
      }
      break;
    }
    case "order.cancelled": {
      const reason = typeof data["reason"] === "string" ? data["reason"] : "";
      vars["motiv"] =
        reason === "auto"
          ? t(REASON_AUTO[summary.paymentMethod] ?? "email.ctx.cancelAuto")
          : reason.trim() !== ""
            ? reason.trim()
            : t("email.ctx.cancelled");
      vars["notaPlata"] = data["paid"] === true ? t("email.ctx.cancelledPaidNote") : "";
      break;
    }
    case "order.refunded":
      vars["suma"] = typeof data["amountMinor"] === "number" ? money(data["amountMinor"]) : "";
      break;
    case "order.shipped":
      vars["awb"] = typeof data["awb"] === "string" ? data["awb"] : "";
      vars["curier"] = typeof data["carrier"] === "string" ? data["carrier"] : "";
      break;
    case "return.received":
    case "return.approved":
    case "return.awb":
    case "return.rejected":
    case "return.parcel_received":
    case "return.inspected":
    case "return.refunded":
    case "return.refunded_points":
    case "return.cancelled": {
      // doar câmpurile destinate clientului: motivul respingerii, AWB-ul de retur, suma rambursată; NICIODATĂ nota internă
      const returnId = typeof data["returnId"] === "string" ? data["returnId"] : "";
      const ret = returnId
        ? await env.db.returnRequest.findFirst({
            where: { id: returnId, orderId: order.id },
            select: {
              id: true,
              number: true,
              rejectReason: true,
              returnCarrier: true,
              returnAwb: true,
              returnTrackingUrl: true,
              refundProductsMinor: true,
              refundShippingMinor: true,
              items: { select: { loyaltyDiscountMinor: true } },
            },
          })
        : null;
      if (!ret) return { kind: "skip", reason: "returul nu mai există" };
      vars["retur"] = `R-${ret.number}`;
      vars["motiv"] = ret.rejectReason?.trim() ?? "";
      vars["awb"] = ret.returnAwb ?? "";
      vars["curier"] = ret.returnCarrier ?? "";
      vars["linkUrmarire"] = ret.returnTrackingUrl ?? "";
      vars["suma"] =
        ret.refundProductsMinor === null
          ? ""
          : money(ret.refundProductsMinor + ret.refundShippingMinor);
      vars["adresaRetur"] = merchant.address;
      vars["puncteIntoarse"] = ret.items.some((item) => item.loyaltyDiscountMinor > 0) ? "da" : "";
      vars["link"] = `${base}/cont/retururi/${ret.id}`;
      break;
    }
    case "internal.invoice_failed":
      vars["motiv"] = typeof data["reason"] === "string" ? data["reason"] : "";
      break;
    case "internal.stock_out": {
      const variantId = typeof data["variantId"] === "string" ? data["variantId"] : "";
      const variant = variantId
        ? await env.db.productVariant.findUnique({
            where: { id: variantId },
            select: { sku: true, product: { select: { title: true } } },
          })
        : null;
      if (!variant) return { kind: "skip", reason: "varianta nu mai există" };
      vars["produs"] = variant.product.title;
      vars["sku"] = variant.sku;
      vars["linkAdmin"] = `${base}/admin/produse/stoc`;
      break;
    }
    default:
      break;
  }

  return {
    kind: "ready",
    definition,
    to: dispatch.recipient,
    context: {
      vars,
      merchant,
      legal,
      order: {
        ...orderModelOf(summary, store, texts),
        // funcția de retragere din contract: adresa apare în confirmarea comenzii (OUG 34/2014 art. 11^1)
        withdrawalLink: `${base}/retragere?comanda=${encodeURIComponent(summary.number)}`,
        // garanția legală privește bunurile: o comandă doar digitală nu primește notificarea
        ...(summary.shipping.kind === "digital"
          ? {}
          : { guarantee: { link: `${base}${GUARANTEE_PATH}`, euLink: GUARANTEE_EU_URL } }),
      },
    },
  };
}
