import { createHmac, timingSafeEqual } from "node:crypto";
import { deriveKey } from "../crypto";
import type { Db } from "../db-tx";
import { setReviewRequestOptOut } from "./review-privacy";

/**
 * Dezabonarea de la cererile de recenzie (Faza 17b): un link SEMNAT în fiecare email, valabil fără autentificare. Jetonul are forma
 * `<id cerere>.<expirare>.<semnătură>`: identificatorul cererii (aleator, fără legătură vizibilă cu clientul), momentul expirării
 * (base 36) și un HMAC-SHA256 peste ele cu o cheie derivată din `APP_KEY`, dedicată acestui scop (aceeași primitivă ca jetonul
 * formularului de contact). Fără semnătură validă nu se poate forma un jeton: nu există enumerare, iar jetonul nu conține emailul.
 * Efectul e idempotent (rândul de dezabonare e unic pe client): refolosirea aceluiași link nu schimbă nimic.
 */
const LABEL = "ecom/review-unsubscribe/v1";

const sign = (appKey: string, body: string): string =>
  createHmac("sha256", deriveKey(appKey, LABEL)).update(body).digest("base64url");

export function issueUnsubscribeToken(appKey: string, requestId: string, expiresAt: Date): string {
  const body = `${requestId}.${expiresAt.getTime().toString(36)}`;
  return `${body}.${sign(appKey, body)}`;
}

export type UnsubscribeTokenCheck =
  { ok: true; requestId: string } | { ok: false; reason: "invalid" | "expired" };

export function verifyUnsubscribeToken(
  appKey: string,
  token: string | undefined,
  now: Date,
): UnsubscribeTokenCheck {
  if (!token || token.length > 200) return { ok: false, reason: "invalid" };
  const parts = token.split(".");
  if (parts.length !== 3) return { ok: false, reason: "invalid" };
  const [requestId, expires, signature] = parts as [string, string, string];
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(requestId) || !/^[0-9a-z]{1,12}$/.test(expires)) {
    return { ok: false, reason: "invalid" };
  }
  const expected = Buffer.from(sign(appKey, `${requestId}.${expires}`));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, reason: "invalid" };
  }
  const expiry = Number.parseInt(expires, 36);
  if (!Number.isFinite(expiry)) return { ok: false, reason: "invalid" };
  if (expiry < now.getTime()) return { ok: false, reason: "expired" };
  return { ok: true, requestId };
}

export type UnsubscribeOutcome = "done" | "invalid" | "expired";

/**
 * Aplică dezabonarea pentru un jeton. Un jeton valid pentru o cerere dispărută, ca și unul alterat, dă același răspuns «invalid»:
 * nimic din răspuns nu spune dacă un client există.
 */
export async function applyUnsubscribe(
  db: Db,
  appKey: string,
  token: string | undefined,
  now: Date,
): Promise<UnsubscribeOutcome> {
  const checked = verifyUnsubscribeToken(appKey, token, now);
  if (!checked.ok) return checked.reason;
  const request = await db.reviewRequest.findUnique({
    where: { id: checked.requestId },
    select: { customerId: true },
  });
  if (!request) return "invalid";
  await setReviewRequestOptOut(db, request.customerId, true);
  return "done";
}
