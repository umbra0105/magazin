import { MARKETING_CONSENT_TEXT } from "@ecom/shared/marketing-constants";
import type { Db } from "../db-tx";

/**
 * Dezabonarea unui rând de abonat, în tranzacția apelantului (linkul din email, administratorul): idempotentă, cu resetarea
 * ferestrei de retrimitere a confirmării și, pentru un abonat legat de un cont, retragerea acordului din cont în aceeași
 * tranzacție (o singură sursă de adevăr). Doar o decizie încă «da» din cont își schimbă momentul.
 */
export async function unsubscribeRow(
  tx: Db,
  row: { id: string; status: string; userId: string | null },
  now: Date,
): Promise<void> {
  if (row.status !== "unsubscribed") {
    await tx.newsletterSubscriber.updateMany({
      where: { id: row.id, status: { not: "unsubscribed" } },
      // după o dezabonare, fereastra de retrimitere a confirmării se resetează: o reînscriere (făcută de titular) nu rămâne
      // blocată o zi fără niciun link valid
      data: { status: "unsubscribed", unsubscribedAt: now, lastConfirmationSentAt: null },
    });
  }
  if (row.userId) {
    await tx.customerPreference.updateMany({
      where: { userId: row.userId, marketingOptIn: true },
      data: {
        marketingOptIn: false,
        marketingDecisionAt: now,
        marketingDecisionText: MARKETING_CONSENT_TEXT,
      },
    });
  }
}
