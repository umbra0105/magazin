/** Rândul din pasul «Facturare» închis. */
export function billingSummary(
  values: {
    isCompany: boolean;
    companyName: string;
    vatId: string;
    billingSame: boolean;
    billing: { fullName: string };
  },
  context: { digitalOnly: boolean; isPickup: boolean },
  messages: { billingSame: string; billingSamePickup: string },
): string {
  if (values.isCompany) return `${values.companyName} · ${values.vatId}`;
  // comanda doar digitală nu are pas de livrare: datele de facturare sunt mereu cele scrise aici
  if (values.billingSame && !context.digitalOnly) {
    return context.isPickup ? messages.billingSamePickup : messages.billingSame;
  }
  return values.billing.fullName;
}
