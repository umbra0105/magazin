import type { Db } from "../db-tx";
import { readNewsletterSettings } from "./newsletter-settings";
import { issueConfirmToken, issueNewsletterUnsubscribeToken } from "./newsletter-tokens";

/**
 * Datele emailurilor newsletterului, citite în momentul TRIMITERII (nu al punerii în coadă): se reverifică totul. Un email care nu
 * mai are rost (funcția oprită, abonatul dezabonat sau în altă stare, destinatar schimbat, cupon oprit sau expirat) se omite.
 * Jetoanele se emit aici și nu se păstrează nicăieri; codul cuponului se citește din baza de date și nu stă în outbox sau în Redis.
 */
const DAY_MS = 86_400_000;

interface PrepareInput {
  subscriberId: string;
  recipient: string;
  appKey: string;
  appUrl: string;
  now: Date;
}

export type NewsletterConfirmEmail =
  | { kind: "ready"; to: string; vars: { link: string; zile: string } }
  | { kind: "skip"; reason: string };

/** Confirmarea abonării: doar pentru un abonat ÎN AȘTEPTARE, cu funcția pornită. Fără link de dezabonare (nu e marketing). */
export async function prepareNewsletterConfirmEmail(
  db: Db,
  input: PrepareInput,
): Promise<NewsletterConfirmEmail> {
  const settings = await readNewsletterSettings(db);
  if (!settings.featureOn) return { kind: "skip", reason: "funcția newsletter e oprită" };
  const row = await db.newsletterSubscriber.findUnique({
    where: { id: input.subscriberId },
    select: { id: true, email: true, status: true, consentAt: true },
  });
  if (!row) return { kind: "skip", reason: "abonatul nu mai există" };
  if (row.email !== input.recipient) return { kind: "skip", reason: "destinatarul s-a schimbat" };
  if (row.status !== "pending") return { kind: "skip", reason: "abonarea nu mai e în așteptare" };
  const base = new URL(input.appUrl).origin;
  const expiresAt = new Date(input.now.getTime() + settings.confirmationDays * DAY_MS);
  const token = issueConfirmToken(
    input.appKey,
    { subscriberId: row.id, consentAt: row.consentAt },
    expiresAt,
  );
  return {
    kind: "ready",
    to: row.email,
    vars: {
      link: `${base}/confirmare-newsletter/${token}`,
      zile: String(settings.confirmationDays),
    },
  };
}

export interface NewsletterWelcomeEmail {
  kind: "ready";
  to: string;
  /** ⚠️ Codul cuponului: doar pentru corpul emailului; nu se loghează. */
  code: string;
  percentBps: number;
  endsAt: Date;
  minSubtotalMinor: number | null;
  unsubscribeLink: string;
  /** Antetele de dezabonare cu un click (RFC 8058). */
  headers: Record<string, string>;
}

/** Emailul de bun venit: doar pentru un abonat CONFIRMAT, cu funcția pornită și cu un cupon încă valabil. */
export async function prepareNewsletterWelcomeEmail(
  db: Db,
  input: PrepareInput,
): Promise<NewsletterWelcomeEmail | { kind: "skip"; reason: string }> {
  const settings = await readNewsletterSettings(db);
  if (!settings.featureOn) return { kind: "skip", reason: "funcția newsletter e oprită" };
  const row = await db.newsletterSubscriber.findUnique({
    where: { id: input.subscriberId },
    select: {
      id: true,
      email: true,
      status: true,
      welcomeCoupon: {
        select: {
          discount: {
            select: {
              code: true,
              isActive: true,
              endsAt: true,
              percentBps: true,
              minSubtotalMinor: true,
            },
          },
        },
      },
    },
  });
  if (!row) return { kind: "skip", reason: "abonatul nu mai există" };
  if (row.email !== input.recipient) return { kind: "skip", reason: "destinatarul s-a schimbat" };
  if (row.status !== "confirmed") return { kind: "skip", reason: "abonatul nu mai e confirmat" };
  const discount = row.welcomeCoupon?.discount;
  if (!discount) return { kind: "skip", reason: "abonatul nu are cupon de bun venit" };
  if (!discount.isActive || !discount.endsAt || discount.endsAt.getTime() <= input.now.getTime()) {
    return { kind: "skip", reason: "cuponul de bun venit nu mai e valabil" };
  }
  if (discount.percentBps === null) return { kind: "skip", reason: "cuponul nu e procentual" };
  const base = new URL(input.appUrl).origin;
  const token = issueNewsletterUnsubscribeToken(input.appKey, row.id);
  return {
    kind: "ready",
    to: row.email,
    code: discount.code,
    percentBps: discount.percentBps,
    endsAt: discount.endsAt,
    minSubtotalMinor: discount.minSubtotalMinor,
    unsubscribeLink: `${base}/dezabonare-newsletter/${token}`,
    headers: unsubscribeHeaders(base, token),
  };
}

/** Antetele `List-Unsubscribe` și `List-Unsubscribe-Post` (RFC 8058): un click din clientul de email, fără pagina intermediară. */
export function unsubscribeHeaders(base: string, token: string): Record<string, string> {
  return {
    "List-Unsubscribe": `<${base}/api/dezabonare-newsletter/${token}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}
