import { MARKETING_CONSENT_TEXT, type NewsletterStatus } from "@ecom/shared/marketing-constants";
import type { Db } from "../db-tx";
import { enqueueConfirmation, normalizeSubscriberEmail } from "./newsletter-email";
import type { NewsletterSettings } from "./newsletter-settings";

/**
 * Contul și abonatul au O SINGURĂ sursă de adevăr (Faza 17c): pentru un client cu cont, `CustomerPreference.marketingOptIn` rămâne
 * decizia, iar rândul `NewsletterSubscriber` cu `userId` o oglindește. Fiecare schimbare (bifa din cont, linkul de dezabonare,
 * confirmarea) se face în ACEEAȘI tranzacție pe ambele, ca să nu poată diverge:
 *
 *  - client cu email VERIFICAT care bifează: confirmat direct (emailul e deja verificat), fără email de confirmare;
 *  - client cu email NEVERIFICAT care bifează: în așteptare, cu email de confirmare (dublu opt-in) cât flag-ul e pornit;
 *  - retragerea acordului = dezabonare;
 *  - rândul unui oaspete cu aceeași adresă (deja confirmat de el) se leagă de cont, nu se dublează.
 *
 * `afterFirstConfirmation` rulează în tranzacție la PRIMA confirmare a abonatului (cuponul de bun venit).
 */
const HOUR = 3_600_000;

export interface AccountConsentInput {
  userId: string;
  optIn: boolean;
  now: Date;
  settings: NewsletterSettings;
  afterFirstConfirmation?: (tx: Db, subscriber: { id: string; email: string }) => Promise<void>;
}

export interface AccountConsentResult {
  /** `null` = nimic de oglindit (cont inexistent sau anonimizat, sau retragere fără niciun rând de abonat). */
  status: NewsletterStatus | null;
  subscriberId: string | null;
  firstConfirmation: boolean;
}

const none: AccountConsentResult = { status: null, subscriberId: null, firstConfirmation: false };

export async function syncAccountConsent(
  tx: Db,
  input: AccountConsentInput,
): Promise<AccountConsentResult> {
  const { userId, optIn, now, settings } = input;
  const user = await tx.user.findUnique({
    where: { id: userId },
    select: { email: true, emailVerified: true, anonymizedAt: true },
  });
  if (!user || user.anonymizedAt !== null) return none;
  const email = normalizeSubscriberEmail(user.email);
  if (!email) return none;

  const existing =
    (await tx.newsletterSubscriber.findUnique({ where: { userId } })) ??
    (await tx.newsletterSubscriber.findUnique({ where: { email } }));
  // un rând legat de ALT cont nu se atinge (nu ar trebui să existe: emailul e unic pe cont)
  if (existing?.userId && existing.userId !== userId) return none;

  if (!optIn) {
    if (!existing) return none;
    if (existing.status !== "unsubscribed") {
      await tx.newsletterSubscriber.update({
        where: { id: existing.id },
        data: { status: "unsubscribed", unsubscribedAt: now, userId, lastConfirmationSentAt: null },
      });
    } else if (!existing.userId) {
      await tx.newsletterSubscriber.update({ where: { id: existing.id }, data: { userId } });
    }
    return { status: "unsubscribed", subscriberId: existing.id, firstConfirmation: false };
  }

  if (existing?.status === "confirmed") {
    if (!existing.userId) {
      await tx.newsletterSubscriber.update({ where: { id: existing.id }, data: { userId } });
    }
    return { status: "confirmed", subscriberId: existing.id, firstConfirmation: false };
  }

  if (user.emailVerified) {
    const data = {
      status: "confirmed",
      source: "account",
      userId,
      consentText: MARKETING_CONSENT_TEXT,
      consentAt: now,
      confirmedAt: existing?.confirmedAt ?? now,
      unsubscribedAt: null,
    };
    const saved = existing
      ? await tx.newsletterSubscriber.update({ where: { id: existing.id }, data })
      : await tx.newsletterSubscriber.create({ data: { ...data, email } });
    const first = existing?.confirmedAt == null;
    if (first && settings.featureOn && settings.welcomeEnabled && input.afterFirstConfirmation) {
      await input.afterFirstConfirmation(tx, { id: saved.id, email });
    }
    return { status: "confirmed", subscriberId: saved.id, firstConfirmation: first };
  }

  // email neverificat: dublu opt-in, ca pentru un oaspete
  const cutoff = new Date(now.getTime() - settings.confirmationResendHours * HOUR);
  if (!existing) {
    const created = await tx.newsletterSubscriber.create({
      data: {
        email,
        userId,
        status: "pending",
        source: "account",
        consentText: MARKETING_CONSENT_TEXT,
        consentAt: now,
        lastConfirmationSentAt: settings.featureOn ? now : null,
      },
    });
    if (settings.featureOn) await enqueueConfirmation(tx, { id: created.id, email }, now);
    return { status: "pending", subscriberId: created.id, firstConfirmation: false };
  }
  // există un rând (în așteptare sau dezabonat): clientul s-a decis chiar el, deci rândul devine «în așteptare» pe loc; emailul de
  // confirmare pleacă doar dacă fereastra de retrimitere a trecut (revendicare atomică) și doar cu flag-ul pornit
  const flip = existing.status === "unsubscribed";
  await tx.newsletterSubscriber.update({
    where: { id: existing.id },
    data: flip
      ? {
          status: "pending",
          source: "account",
          userId,
          consentText: MARKETING_CONSENT_TEXT,
          consentAt: now,
          unsubscribedAt: null,
        }
      : { userId },
  });
  if (settings.featureOn) {
    const claimed = await tx.newsletterSubscriber.updateMany({
      where: {
        id: existing.id,
        OR: [{ lastConfirmationSentAt: null }, { lastConfirmationSentAt: { lte: cutoff } }],
      },
      data: { lastConfirmationSentAt: now },
    });
    if (claimed.count === 1) await enqueueConfirmation(tx, { id: existing.id, email }, now);
  }
  return { status: "pending", subscriberId: existing.id, firstConfirmation: false };
}
