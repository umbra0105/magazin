import { createHmac, timingSafeEqual } from "node:crypto";
import { deriveKey } from "../crypto";

/**
 * Jetoanele newsletterului (Faza 17c), semnate HMAC-SHA256 cu chei derivate din `APP_KEY`, câte una pe SCOP (scopurile sunt
 * distincte, deci un jeton nu se acceptă în locul celuilalt, nici dacă i se schimbă prefixul):
 *
 *  - **confirmare** `<abonat>.<acord>.<expirare>.<semnătură>`: `acord` = momentul deciziei de consimțământ (base 36), deci un link
 *    vechi nu mai confirmă o abonare nouă (după dezabonare și reînscriere); expiră după `newsletter.confirmationDays`;
 *  - **dezabonare** `<abonat>.<semnătură>`: FĂRĂ expirare și fără nicio legătură cu setările sau cu flag-urile (trebuie să
 *    funcționeze oricând; efectul e idempotent și nu poate face decât să oprească mesajele).
 *
 * Niciun jeton nu conține emailul; identificatorul abonatului e aleator, iar fără semnătură validă nu se poate forma un jeton.
 */
const CONFIRM_LABEL = "ecom/newsletter-confirm/v1";
const UNSUBSCRIBE_LABEL = "ecom/newsletter-unsubscribe/v1";
const MAX_TOKEN = 200;
const ID_SHAPE = /^[A-Za-z0-9_-]{1,64}$/;
const TIME_SHAPE = /^[0-9a-z]{1,12}$/;

const sign = (appKey: string, label: string, body: string): string =>
  createHmac("sha256", deriveKey(appKey, label)).update(body).digest("base64url");

const matches = (expected: string, given: string): boolean => {
  const a = Buffer.from(expected);
  const b = Buffer.from(given);
  return a.length === b.length && timingSafeEqual(a, b);
};

export interface ConfirmTokenSubject {
  subscriberId: string;
  /** Momentul deciziei de consimțământ a abonării pe care o confirmă linkul. */
  consentAt: Date;
}

export function issueConfirmToken(
  appKey: string,
  subject: ConfirmTokenSubject,
  expiresAt: Date,
): string {
  const body = `${subject.subscriberId}.${subject.consentAt.getTime().toString(36)}.${expiresAt.getTime().toString(36)}`;
  return `${body}.${sign(appKey, CONFIRM_LABEL, body)}`;
}

export type ConfirmTokenCheck =
  | { ok: true; subscriberId: string; consentAt: Date }
  | { ok: false; reason: "invalid" | "expired" };

export function verifyConfirmToken(
  appKey: string,
  token: string | undefined,
  now: Date,
): ConfirmTokenCheck {
  if (!token || token.length > MAX_TOKEN) return { ok: false, reason: "invalid" };
  const parts = token.split(".");
  if (parts.length !== 4) return { ok: false, reason: "invalid" };
  const [subscriberId, consent, expires, signature] = parts as [string, string, string, string];
  if (!ID_SHAPE.test(subscriberId) || !TIME_SHAPE.test(consent) || !TIME_SHAPE.test(expires)) {
    return { ok: false, reason: "invalid" };
  }
  if (!matches(sign(appKey, CONFIRM_LABEL, `${subscriberId}.${consent}.${expires}`), signature)) {
    return { ok: false, reason: "invalid" };
  }
  const expiry = Number.parseInt(expires, 36);
  const consentAt = Number.parseInt(consent, 36);
  if (!Number.isFinite(expiry) || !Number.isFinite(consentAt)) {
    return { ok: false, reason: "invalid" };
  }
  if (expiry < now.getTime()) return { ok: false, reason: "expired" };
  return { ok: true, subscriberId, consentAt: new Date(consentAt) };
}

export function issueNewsletterUnsubscribeToken(appKey: string, subscriberId: string): string {
  return `${subscriberId}.${sign(appKey, UNSUBSCRIBE_LABEL, subscriberId)}`;
}

export type NewsletterUnsubscribeCheck =
  { ok: true; subscriberId: string } | { ok: false; reason: "invalid" };

export function verifyNewsletterUnsubscribeToken(
  appKey: string,
  token: string | undefined,
): NewsletterUnsubscribeCheck {
  if (!token || token.length > MAX_TOKEN) return { ok: false, reason: "invalid" };
  const parts = token.split(".");
  if (parts.length !== 2) return { ok: false, reason: "invalid" };
  const [subscriberId, signature] = parts as [string, string];
  if (!ID_SHAPE.test(subscriberId)) return { ok: false, reason: "invalid" };
  if (!matches(sign(appKey, UNSUBSCRIBE_LABEL, subscriberId), signature)) {
    return { ok: false, reason: "invalid" };
  }
  return { ok: true, subscriberId };
}
