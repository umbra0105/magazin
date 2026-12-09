import type { Db } from "../db-tx";

/**
 * Marketingul și datele personale ale clientului (Faza 17c): exportul contului și ștergerea lui. Exportul alege câmpurile EXPLICIT:
 * fără emailul (e deja în cont), fără id-uri și fără identificatorul coșului.
 */
export interface MarketingExport {
  newsletter: {
    status: string;
    source: string;
    consentText: string;
    consentAt: string;
    confirmedAt: string | null;
    unsubscribedAt: string | null;
  } | null;
  abandonedCartReminders: {
    step: number;
    status: string;
    episodeAt: string;
    sentAt: string | null;
  }[];
}

/** Abonarea și mementourile clientului; `null` dacă nu are nici una (exportul nu arată o secțiune goală). */
export async function buildMarketingExport(
  db: Db,
  userId: string,
): Promise<MarketingExport | null> {
  const [subscriber, reminders] = await Promise.all([
    db.newsletterSubscriber.findUnique({
      where: { userId },
      select: {
        status: true,
        source: true,
        consentText: true,
        consentAt: true,
        confirmedAt: true,
        unsubscribedAt: true,
      },
    }),
    db.abandonedCartReminder.findMany({
      where: { userId },
      orderBy: [{ episodeAt: "asc" }, { step: "asc" }],
      select: { step: true, status: true, episodeAt: true, sentAt: true },
    }),
  ]);
  if (!subscriber && reminders.length === 0) return null;
  return {
    newsletter: subscriber
      ? {
          status: subscriber.status,
          source: subscriber.source,
          consentText: subscriber.consentText,
          consentAt: subscriber.consentAt.toISOString(),
          confirmedAt: subscriber.confirmedAt?.toISOString() ?? null,
          unsubscribedAt: subscriber.unsubscribedAt?.toISOString() ?? null,
        }
      : null,
    abandonedCartReminders: reminders.map((row) => ({
      step: row.step,
      status: row.status,
      episodeAt: row.episodeAt.toISOString(),
      sentAt: row.sentAt?.toISOString() ?? null,
    })),
  };
}

/**
 * Șterge abonarea și mementourile unui client, în tranzacția apelantului (cea a anonimizării): rândul de abonat al contului ȘI al
 * unui oaspete cu aceeași adresă (altfel adresa ar rămâne într-un rând), legătura cuponului de bun venit (cuponul rămas fără
 * stăpân se oprește) și mementourile. `email` e adresa REALĂ, citită înainte de anonimizare.
 */
export async function eraseMarketingData(
  tx: Db,
  input: { userId: string; email: string },
): Promise<{ subscribers: number; reminders: number }> {
  const email = input.email.trim().toLowerCase();
  const subscribers = await tx.newsletterSubscriber.findMany({
    where: { OR: [{ userId: input.userId }, { email }] },
    select: { id: true, welcomeCoupon: { select: { discountId: true } } },
  });
  const discountIds = subscribers.flatMap((row) =>
    row.welcomeCoupon ? [row.welcomeCoupon.discountId] : [],
  );
  const deleted = await tx.newsletterSubscriber.deleteMany({
    where: { id: { in: subscribers.map((row) => row.id) } },
  });
  if (discountIds.length > 0) {
    await tx.discount.updateMany({ where: { id: { in: discountIds } }, data: { isActive: false } });
  }
  const reminders = await tx.abandonedCartReminder.deleteMany({ where: { userId: input.userId } });
  return { subscribers: deleted.count, reminders: reminders.count };
}
