import { DomainError } from "@ecom/shared";

/** Codurile stabile ale refuzurilor de la checkout și de la plasarea comenzii (interfața le traduce în mesaje în română). */
export const ORDER_ERROR_CODES = [
  "ORDER_GUEST_CHECKOUT_DISABLED",
  "ORDER_CART_NOT_READY",
  "ORDER_CART_CHANGED",
  "ORDER_TOTAL_CHANGED",
  /** Faza 17a: codul de reducere văzut de client nu mai poate fi folosit; comanda nu se plasează. */
  /** Faza 16d: acordul a fost dat pe alte versiuni ale paginilor legale decât cele publicate acum. */
  "CHECKOUT_CONSENT_CHANGED",
  /** Rămâne pentru ofertele de plată (`OFFER_DIGITAL_NOT_SUPPORTED`); checkout-ul nu îl mai întoarce din Faza 14c. */
  "ORDER_DIGITAL_NOT_SUPPORTED",
  /** Faza 14c: coșul are produse digitale, iar cumpărătorul nu e autentificat (oaspetele merge la autentificare, coșul se păstrează). */
  "ORDER_LOGIN_REQUIRED",
  /** Faza 14c: cont cu emailul neverificat; produsele digitale se comandă doar cu un cont verificat. */
  "ORDER_EMAIL_NOT_VERIFIED",
  /** Faza 14c: bifa de renunțare la dreptul de retragere lipsește sau are o versiune veche a textului. */
  "ORDER_DIGITAL_CONSENT_REQUIRED",
  "ORDER_VOUCHER_CONSENT_REQUIRED",
  /** Faza 14c: o linie digitală cu cantitate peste 1 (un produs digital se cumpără o singură dată). */
  "ORDER_DIGITAL_QUANTITY",
  "ORDER_COUNTRY_NOT_ALLOWED",
  "ORDER_OFFER_UNAVAILABLE",
  /** Nu există nicio ofertă de livrare (fără curier și fără tarife pentru județ): comanda cu livrare nu se poate plasa. */
  "ORDER_SHIPPING_UNAVAILABLE",
  "ORDER_QUANTITY_INVALID",
  "ORDER_CUI_INVALID",
  "ORDER_BANK_DETAILS_MISSING",
  "ORDER_NOT_FOUND",
  "ORDER_PAYMENT_NOT_PENDING",
  "ORDER_RESERVATION_EXPIRED",
  "ORDER_CARD_UNAVAILABLE",
  /** Faza 15b: punctele nu se pot folosi (program oprit, tratament TVA nesetat, fără cont). */
  "ORDER_POINTS_UNAVAILABLE",
  /** Faza 15b: mai multe puncte decât permite comanda sau sub minimul de folosit. */
  "ORDER_POINTS_INVALID",
  /** Marcajul «La furnizor»: comandă care nu mai e activă sau text prea lung. */
  "ORDER_SUPPLIER_MARK_INVALID",
  /** Anularea: motiv lipsă sau prea lung, comandă care nu mai poate fi anulată (încheiată, expediată). */
  "ORDER_CANCEL_INVALID",
  /** Anularea unei comenzi plătite cere decizia explicită «NU se rambursează automat». */
  "ORDER_CANCEL_PAID_NEEDS_DECISION",
  "ORDER_PROCESSING_INVALID",
  /** «Marchează ridicată»: comanda nu are ridicare personală sau starea ei nu permite ridicarea. */
  "ORDER_PICKUP_INVALID",
  /** Corectarea contactului sau a adresei: date invalide sau comandă care nu se mai editează. */
  "ORDER_EDIT_INVALID",
  "ORDER_NOTE_INVALID",
  /** «Marchează plătit» (transfer): suma primită diferă de total (fără decizie explicită), sumă sau referință invalide. */
  "ORDER_PAYMENT_AMOUNT_MISMATCH",
  "ORDER_PAYMENT_AMOUNT_INVALID",
  "ORDER_PAYMENT_REFERENCE_INVALID",
  /** «Marchează încasat» (ramburs): data virării în viitor sau înaintea plasării comenzii. */
  "ORDER_PAYMENT_DATE_INVALID",
  /** Vederile salvate: nume sau filtre invalide, nume duplicat, limită atinsă, vedere inexistentă. */
  "ORDER_VIEW_INVALID",
  "ORDER_VIEW_DUPLICATE",
  "ORDER_VIEW_LIMIT",
  "ORDER_VIEW_NOT_FOUND",
  /** Cererea de instalare: comanda nu are cerere sau starea nu e validă. */
  "ORDER_INSTALLATION_INVALID",
] as const;
export type OrderErrorCode = (typeof ORDER_ERROR_CODES)[number];

export class OrderError extends DomainError {
  constructor(code: OrderErrorCode, message: string, details?: unknown) {
    super(code, message, details);
  }
}
