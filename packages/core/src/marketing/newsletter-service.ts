import { z } from "zod";
import { ValidationError, getLogger } from "@ecom/shared";
import { MARKETING_CONSENT_TEXT } from "@ecom/shared/marketing-constants";
import type { CounterStore } from "../auth/counter-store";
import { inTx, type Db } from "../db-tx";
import { enqueueConfirmation, normalizeSubscriberEmail } from "./newsletter-email";
import type { NewsletterSettings } from "./newsletter-settings";
import { verifyConfirmToken, verifyNewsletterUnsubscribeToken } from "./newsletter-tokens";
import { createHash } from "node:crypto";

/**
 * Serviciile PUBLICE ale newsletterului (Faza 17c): înscrierea (formularul din subsol și bifa de la comandă), confirmarea prin link
 * și dezabonarea prin link. Reguli:
 *
 *  - **anti-enumerare**: răspunsul la înscriere e ACELAȘI pentru adresă nouă, în așteptare, confirmată sau dezabonată; fiecare
 *    apel așteaptă o durată minimă, ca timpii să nu trădeze diferența; emailul de confirmare se retrimite cel mult o dată pe
 *    fereastra din setări;
 *  - **dublu opt-in**: nimeni nu devine «confirmat» fără un jeton semnat, valid, neexpirat, legat de decizia de consimțământ;
 *  - **dezabonarea merge ÎNTOTDEAUNA**, indiferent de flag-uri sau setări, și nu depinde de niciun termen;
 *  - cu flag-ul `newsletter` oprit, înscrierea și confirmarea nu fac nimic.
 */
const HOUR_SECONDS = 3_600;
const DAY_SECONDS = 86_400;
const HOUR_MS = 3_600_000;
/** Durata minimă a răspunsului la înscriere (milisecunde): peste ea nu mai trădează nimic ramura aleasă. */
export const SIGNUP_MIN_RESPONSE_MS = 250;

export interface NewsletterDeps {
  db: Db;
  counter: CounterStore;
  appKey: string;
  now: () => Date;
  /** Setările citite din bază la fiecare apel (fără cache). */
  readSettings: () => Promise<NewsletterSettings>;
  /** Așteaptă până se împlinește durata minimă (implicit: somn real). Injectabil în teste. */
  pad?: (startedAtMs: number, minMs: number) => Promise<void>;
  minResponseMs?: number;
  /** Rulează în tranzacție la PRIMA confirmare (cuponul de bun venit). */
  afterFirstConfirmation?: (tx: Db, subscriber: { id: string; email: string }) => Promise<void>;
}

const defaultPad = async (startedAtMs: number, minMs: number): Promise<void> => {
  const wait = startedAtMs + minMs - Date.now();
  if (wait > 0) await new Promise<void>((resolve) => setTimeout(resolve, wait));
};

const subscribeSchema = z.object({
  email: z
    .string()
    .max(320, "Adresa de email nu pare corectă")
    .transform((value, ctx) => {
      const normalized = normalizeSubscriberEmail(value);
      if (!normalized) {
        ctx.addIssue({ code: "custom", message: "Adresa de email nu pare corectă" });
        return z.NEVER;
      }
      return normalized;
    }),
  source: z.enum(["footer", "checkout"]),
  /** Câmpul-capcană: un om nu îl completează. */
  website: z.string().max(500).optional(),
});

export type NewsletterSubscribeInput = z.input<typeof subscribeSchema>;

export interface NewsletterSubscribeResult {
  /** Pentru server: răspunsul public e același pentru «accepted» și «trap». */
  outcome: "accepted" | "trap" | "limited" | "disabled";
  retryAfterSeconds?: number;
}

export type NewsletterConfirmResult =
  | { outcome: "confirmed" | "already"; firstConfirmation: boolean }
  | { outcome: "invalid" | "expired" | "unavailable" };

export type NewsletterUnsubscribeResult = "done" | "invalid";

/** Cheia limitei pe adresă nu poartă adresa în clar. */
const emailKey = (email: string): string =>
  `newsletter:email:${createHash("sha256").update(email).digest("base64url")}`;

export class NewsletterService {
  constructor(private readonly deps: NewsletterDeps) {}

  /** Înscrierea. Aruncă `ValidationError` doar pentru o adresă care nu arată a adresă. */
  async subscribe(
    raw: NewsletterSubscribeInput,
    from: { ip: string | null },
  ): Promise<NewsletterSubscribeResult> {
    const startedAt = Date.now();
    try {
      return await this.subscribeInner(raw, from);
    } finally {
      await (this.deps.pad ?? defaultPad)(
        startedAt,
        this.deps.minResponseMs ?? SIGNUP_MIN_RESPONSE_MS,
      );
    }
  }

  private async subscribeInner(
    raw: NewsletterSubscribeInput,
    from: { ip: string | null },
  ): Promise<NewsletterSubscribeResult> {
    const { counter } = this.deps;
    const settings = await this.deps.readSettings();
    if (!settings.featureOn) return { outcome: "disabled" };
    const byIp = await counter.increment(`newsletter:ip:${from.ip ?? "unknown"}`, HOUR_SECONDS);
    const ipLimit = from.ip ? settings.signupPerIpPerHour : settings.signupUnknownIpPerHour;
    if (byIp.count > ipLimit) return { outcome: "limited", retryAfterSeconds: byIp.ttlSeconds };

    const parsed = subscribeSchema.safeParse(raw);
    if (!parsed.success) {
      throw new ValidationError(
        parsed.error.issues[0]?.message ?? "Adresa de email nu pare corectă",
      );
    }
    const input = parsed.data;
    if (input.website) {
      const trapped = await counter.increment("newsletter:trap", DAY_SECONDS);
      getLogger().info({ count: trapped.count }, "înscriere newsletter: capcană completată");
      return { outcome: "trap" };
    }
    const byEmail = await counter.increment(emailKey(input.email), DAY_SECONDS);
    // peste limita pe adresă: răspuns identic cu un succes, dar nu se mai face nimic (nu trădează nimic)
    if (byEmail.count > settings.signupPerEmailPerDay) return { outcome: "accepted" };

    await this.record(input.email, input.source, this.deps.now(), settings);
    return { outcome: "accepted" };
  }

  private async record(
    email: string,
    source: "footer" | "checkout",
    now: Date,
    settings: NewsletterSettings,
  ): Promise<void> {
    const cutoff = new Date(now.getTime() - settings.confirmationResendHours * HOUR_MS);
    await inTx(this.deps.db, async (tx) => {
      let row = await tx.newsletterSubscriber.findUnique({ where: { email } });
      if (!row) {
        const created = await tx.newsletterSubscriber.createMany({
          data: [
            {
              email,
              status: "pending",
              source,
              consentText: MARKETING_CONSENT_TEXT,
              consentAt: now,
              lastConfirmationSentAt: now,
            },
          ],
          skipDuplicates: true,
        });
        row = await tx.newsletterSubscriber.findUniqueOrThrow({ where: { email } });
        if (created.count === 1) {
          await enqueueConfirmation(tx, { id: row.id, email }, now);
          return;
        }
        // altcineva a creat rândul între timp: se continuă ca pentru un rând existent
      }
      if (row.status === "confirmed") return;
      const flip = row.status === "unsubscribed";
      const claimed = await tx.newsletterSubscriber.updateMany({
        where: {
          id: row.id,
          status: flip ? "unsubscribed" : "pending",
          OR: [{ lastConfirmationSentAt: null }, { lastConfirmationSentAt: { lte: cutoff } }],
        },
        data: flip
          ? {
              status: "pending",
              source,
              consentText: MARKETING_CONSENT_TEXT,
              consentAt: now,
              unsubscribedAt: null,
              lastConfirmationSentAt: now,
            }
          : { lastConfirmationSentAt: now },
      });
      if (claimed.count === 1) await enqueueConfirmation(tx, { id: row.id, email }, now);
    });
  }

  /** Confirmarea prin link. Doar un jeton semnat, valid și neexpirat, pe un abonat în așteptare, îl face «confirmat». */
  async confirmSubscription(token: string | undefined): Promise<NewsletterConfirmResult> {
    const settings = await this.deps.readSettings();
    if (!settings.featureOn) return { outcome: "unavailable" };
    const now = this.deps.now();
    const checked = verifyConfirmToken(this.deps.appKey, token, now);
    if (!checked.ok) return { outcome: checked.reason };
    return inTx(this.deps.db, async (tx): Promise<NewsletterConfirmResult> => {
      const row = await tx.newsletterSubscriber.findUnique({ where: { id: checked.subscriberId } });
      // abonare dezabonată între timp, sau link dintr-o decizie mai veche: nu se mai poate refolosi
      if (!row || row.status === "unsubscribed") return { outcome: "invalid" };
      if (row.consentAt.getTime() !== checked.consentAt.getTime()) return { outcome: "invalid" };
      if (row.status === "confirmed") return { outcome: "already", firstConfirmation: false };
      const updated = await tx.newsletterSubscriber.updateMany({
        where: { id: row.id, status: "pending", consentAt: row.consentAt },
        data: { status: "confirmed", confirmedAt: row.confirmedAt ?? now },
      });
      if (updated.count === 0) {
        // pierdută o cursă: starea de acum hotărăște (dezabonat între timp = linkul nu mai e valabil)
        const now2 = await tx.newsletterSubscriber.findUnique({
          where: { id: row.id },
          select: { status: true },
        });
        return now2?.status === "confirmed"
          ? { outcome: "already", firstConfirmation: false }
          : { outcome: "invalid" };
      }
      if (row.userId) {
        await tx.customerPreference.upsert({
          where: { userId: row.userId },
          create: {
            userId: row.userId,
            marketingOptIn: true,
            marketingDecisionAt: now,
            marketingDecisionText: MARKETING_CONSENT_TEXT,
          },
          update: {
            marketingOptIn: true,
            marketingDecisionAt: now,
            marketingDecisionText: MARKETING_CONSENT_TEXT,
          },
        });
      }
      const first = row.confirmedAt === null;
      if (first && settings.welcomeEnabled && this.deps.afterFirstConfirmation) {
        await this.deps.afterFirstConfirmation(tx, { id: row.id, email: row.email });
      }
      return { outcome: "confirmed", firstConfirmation: first };
    });
  }

  /**
   * Dezabonarea prin link: NU depinde de flag-uri, de setări sau de vreun termen. Idempotentă. Un jeton valid pentru un abonat
   * șters (la cerere) dă tot «gata»: nu mai e nimic de oprit, iar jetonul nu se poate falsifica, deci nu dezvăluie nimic.
   */
  async unsubscribe(token: string | undefined): Promise<NewsletterUnsubscribeResult> {
    const checked = verifyNewsletterUnsubscribeToken(this.deps.appKey, token);
    if (!checked.ok) return "invalid";
    const now = this.deps.now();
    await inTx(this.deps.db, async (tx) => {
      const row = await tx.newsletterSubscriber.findUnique({ where: { id: checked.subscriberId } });
      if (!row) return;
      if (row.status !== "unsubscribed") {
        await tx.newsletterSubscriber.updateMany({
          where: { id: row.id, status: { not: "unsubscribed" } },
          // după o dezabonare, fereastra de retrimitere a confirmării se resetează: o reînscriere (făcută de titular) nu rămâne
          // blocată o zi fără niciun link valid
          data: { status: "unsubscribed", unsubscribedAt: now, lastConfirmationSentAt: null },
        });
      }
      if (row.userId) {
        // doar dacă decizia din cont mai e «da»: o decizie deja retrasă își păstrează momentul
        await tx.customerPreference.updateMany({
          where: { userId: row.userId, marketingOptIn: true },
          data: {
            marketingOptIn: false,
            marketingDecisionAt: now,
            marketingDecisionText: MARKETING_CONSENT_TEXT,
          },
        });
      }
    });
    return "done";
  }
}
