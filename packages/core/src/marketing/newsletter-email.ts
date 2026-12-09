import { z } from "zod";
import type { Db } from "../db-tx";
import { enqueueDispatches } from "../email/dispatch";

/** Șabloanele emailurilor de marketing legate în Faza 17c (cele din `packages/emails`). */
export const NEWSLETTER_CONFIRM_TEMPLATE = "marketing.newsletter_confirm";
export const NEWSLETTER_WELCOME_TEMPLATE = "marketing.newsletter_welcome";

const EMAIL = z.string().email().max(254);

/** Emailul abonatului, normalizat (litere mici, fără spații la capete); `null` dacă nu arată a adresă. */
export function normalizeSubscriberEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const value = raw.trim().toLowerCase();
  return EMAIL.safeParse(value).success ? value : null;
}

/** Cheia unică a emailului de confirmare: o nouă trimitere (după fereastra de retrimitere) are alt moment, deci altă cheie. */
export const confirmEventKey = (subscriberId: string, sentAt: Date): string =>
  `newsletter-confirm:${subscriberId}:${sentAt.getTime()}`;

/** Pune emailul de confirmare în outbox, în tranzacția apelantului. Payload-ul e doar identificatorul abonatului. */
export async function enqueueConfirmation(
  tx: Db,
  subscriber: { id: string; email: string },
  sentAt: Date,
): Promise<void> {
  await enqueueDispatches(tx, [
    {
      template: NEWSLETTER_CONFIRM_TEMPLATE,
      eventKey: confirmEventKey(subscriber.id, sentAt),
      recipient: subscriber.email,
      audience: "customer",
      data: { subscriberId: subscriber.id },
    },
  ]);
}
