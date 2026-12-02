import { createHmac, timingSafeEqual } from "node:crypto";
import { deriveKey } from "../crypto";

/**
 * Jetonul de timp al formularului de contact (Faza 16c): momentul emiterii, semnat HMAC cu o cheie derivată din `APP_KEY`,
 * dedicată acestui scop. Dovedește cât a stat formularul deschis, fără sesiune, fără cookie și fără serviciu extern. Nu
 * identifică pe nimeni.
 */
const LABEL = "ecom/contact-form/v1";

export type ContactTokenCheck = "ok" | "missing" | "invalid" | "too_fast" | "too_old";

const sign = (appKey: string, issued: string): string =>
  createHmac("sha256", deriveKey(appKey, LABEL)).update(issued).digest("base64url");

export function issueContactToken(appKey: string, at: Date): string {
  const issued = at.getTime().toString(36);
  return `${issued}.${sign(appKey, issued)}`;
}

export function checkContactToken(
  appKey: string,
  token: string | undefined,
  now: Date,
  limits: { minSeconds: number; maxAgeMinutes: number },
): ContactTokenCheck {
  if (!token) return "missing";
  const [issued, signature, ...rest] = token.split(".");
  if (!issued || !signature || rest.length > 0) return "invalid";
  const expected = Buffer.from(sign(appKey, issued));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return "invalid";
  const age = now.getTime() - Number.parseInt(issued, 36);
  if (!Number.isFinite(age) || age < 0) return "invalid";
  if (age < limits.minSeconds * 1000) return "too_fast";
  if (age > limits.maxAgeMinutes * 60_000) return "too_old";
  return "ok";
}
