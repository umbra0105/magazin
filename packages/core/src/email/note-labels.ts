/**
 * Etichetele scurte ale șabloanelor de email, pentru linia de context a notificării «Un email a rămas netrimis» (Faza 11). Aceleași
 * texte ca în catalogul de șabloane (`packages/emails/src/catalog.ts`, câmpul `label`); `core` nu depinde de pachetul de emailuri,
 * deci un test din `packages/jobs` (care vede ambele) le ține identice. Un șablon necunoscut primește eticheta generică.
 */
export const EMAIL_NOTE_LABELS: Readonly<Record<string, string>> = {
  "order.confirmation": "Confirmare comandă",
  "order.proforma": "Proformă (transfer bancar)",
  "order.payment_received": "Plată primită",
  "order.payment_failed": "Plată eșuată",
  "order.processing": "Comandă în procesare",
  "order.shipped": "Comandă expediată",
  "order.delivered": "Comandă livrată",
  "order.cancelled": "Comandă anulată",
  "order.refunded": "Rambursare confirmată",
  "order.stock_lost": "Plată primită după expirarea rezervării",
  "voucher.received": "Voucher cadou: către destinatar",
  "voucher.purchased": "Voucher cadou: confirmare către cumpărător",
  "voucher.expiring": "Voucher cadou care expiră",
  "voucher.forfeited": "Valoare de voucher nerestituită",
  "order.voucher_lost": "Plată primită fără soldul de voucher necesar",
  "offer.payment_link": "Oferta de plată: linkul către client",
  "internal.order_new": "Notificare internă: comandă nouă",
  "internal.stock_out": "Notificare internă: stoc epuizat",
  "internal.installation_request": "Notificare internă: cerere de instalare",
  "internal.stock_sync_stale": "Alertă internă: sincronizarea Oblio e neactualizată",
  "internal.backup_problem": "Alertă internă: copia de siguranță zilnică nu reușește",
  "internal.drive_copy_problem": "Alertă internă: copia din Google Drive are o problemă",
  "internal.contact_message": "Alertă internă: mesaj nou din formularul de contact",
  "internal.withdrawal": "Alertă internă: declarație de retragere",
  "withdrawal.acknowledgment": "Confirmarea primirii declarației de retragere",
  "internal.invoice_failed": "Alertă internă: factura nu s-a putut emite",
  "internal.report_sales": "Raport programat: vânzări",
  "internal.report_late": "Raport programat: colete întârziate",
};

export const emailNoteLabel = (template: string): string =>
  EMAIL_NOTE_LABELS[template] ?? "Email netrimis";
