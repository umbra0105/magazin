/**
 * Regulile de siguranță ale probei, ca funcții pure (testate în `test/proba-vps/safety.test.ts`). Ce nu se poate verifica
 * oprește proba: nimic nu se presupune.
 */
export interface JournalEntry {
  action: string;
  entityId: string;
}

/** Acțiunile din jurnal care înseamnă «s-au salvat date de furnizor» și ce fel de furnizor. */
const PROVIDER_SAVES: Record<string, string> = {
  "payment.provider.save": "plată",
  "invoicing.provider.save": "facturare",
  "shipping.carrier.save": "curier",
};
const INTEGRATION_TYPES: Record<string, string> = {
  payment: "plată",
  invoicing: "facturare",
  shipping: "curier",
};

/** Acțiunile de căutat în jurnal (filtrul potrivește începutul numelui). */
export const JOURNAL_ACTIONS = [...Object.keys(PROVIDER_SAVES), "integration.update"] as const;

export function journalStops(entries: readonly JournalEntry[]): string[] {
  const stops: string[] = [];
  for (const { action, entityId } of entries) {
    const kind =
      action === "integration.update"
        ? INTEGRATION_TYPES[entityId.split(":")[0] ?? ""]
        : PROVIDER_SAVES[action];
    if (kind === undefined) continue;
    stops.push(
      `În jurnalul de audit există o salvare de date pentru un furnizor de ${kind} (${entityId || action}). ` +
        "Proba nu rulează pe o instalare în care s-au configurat chei.",
    );
  }
  return [...new Set(stops)];
}

export interface Surfaces {
  /**
   * «unknown-empty»: lista (de facturat sau de expediat) e goală, deci ecranul nu spune nimic. Ecranele de configurare
   * sunt doar ale proprietarului, așa că dovada rămâne jurnalul de audit (imuabil), citit separat.
   */
  invoiceProvider: "on" | "off" | "unknown-empty" | "unreadable";
  carrier: "active" | "none" | "unknown-empty" | "unreadable";
}

export function surfaceStops(surfaces: Surfaces): string[] {
  const stops: string[] = [];
  if (surfaces.invoiceProvider === "on") stops.push("Este activ un furnizor de facturare.");
  if (surfaces.invoiceProvider === "unreadable")
    stops.push("Nu pot citi ecranul «Comenzi fără factură», deci nu pot verifica facturarea.");
  if (surfaces.carrier === "active") stops.push("Este activ un curier integrat.");
  if (surfaces.carrier === "unreadable")
    stops.push("Nu pot citi ecranul «Expediere în masă», deci nu pot verifica curierii.");
  return stops;
}

export const ALLOWED_PAYMENT_METHODS = ["cod", "bank_transfer", "gift_voucher"];

export function paymentStops(methods: readonly string[]): string[] {
  if (methods.length === 0) return ["Nu am putut citi metodele de plată de la finalizare."];
  const foreign = methods.filter((method) => !ALLOWED_PAYMENT_METHODS.includes(method));
  if (foreign.length === 0) return [];
  return [
    `La finalizare există o metodă de plată cu bani reali (${foreign.join(", ")}). Proba nu continuă.`,
  ];
}

/**
 * Destinatarii notificărilor interne: `null` = setarea nu a fost schimbată niciodată (implicit nu primește nimeni).
 * Adresele nu se scriu în mesaj.
 */
export function recipientStops(
  recipients: readonly string[] | null | "unreadable",
  probeEmail: string,
): string[] {
  if (recipients === "unreadable")
    return ["Nu pot citi destinatarii notificărilor interne din jurnalul de audit."];
  const other = (recipients ?? []).filter(
    (address) => address.trim().toLowerCase() !== probeEmail.trim().toLowerCase(),
  );
  if (other.length === 0) return [];
  return [
    "La «Setări» → «Email», în «Destinatari pentru notificările interne» sunt adrese care nu sunt adresa de probă " +
      `(${other.length}). Lasă doar adresa de probă (sau golește lista) și pornește din nou.`,
  ];
}

const DESTRUCTIVE = /[șşs]terge|gole[șşs]te|goli[tr]|restaur|reseteaz|dezinstaleaz/i;

/** Proba nu apasă niciodată pe un control care șterge, golește, resetează sau restaurează. */
export function assertSafeClick(label: string): void {
  if (DESTRUCTIVE.test(label.normalize("NFC")))
    throw new Error(`Refuz apăsarea pe «${label.trim().slice(0, 60)}»: ar putea șterge date.`);
}

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/** O cerere care scrie spre altă origine decât serverul probat se blochează în browser. */
export function isForeignWrite(method: string, url: string, base: string): boolean {
  if (READ_METHODS.has(method.toUpperCase())) return false;
  return new URL(url).origin !== new URL(base).origin;
}
