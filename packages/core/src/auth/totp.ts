import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * TOTP (RFC 6238, SHA-1, 6 cifre, pas de 30 de secunde), exact ca în pluginul `twoFactor` din better-auth: secretul e șirul
 * generat de plugin, folosit ca octeți UTF-8. Ne trebuie separat pentru că pluginul spune doar „corect / greșit”, iar ca un
 * cod să nu treacă a doua oară trebuie să știm CARE pas a fost folosit.
 */
export const TOTP_PERIOD_SECONDS = 30;
export const TOTP_DIGITS = 6;
/** Câți pași înainte și înapoi se acceptă (ceasuri ușor decalate). Aceeași fereastră ca a pluginului. */
const WINDOW = 1;
const CODE_SHAPE = /^[0-9]{6}$/;

export const totpStepAt = (nowMs: number): number => Math.floor(nowMs / 1000 / TOTP_PERIOD_SECONDS);

export function totpCodeAt(secret: string, step: number): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac("sha1", secret).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const value = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(value % 10 ** TOTP_DIGITS).padStart(TOTP_DIGITS, "0");
}

/** Pasul al cărui cod este `code` (cel mai nou din fereastră), sau `null`. */
export function matchTotpStep(secret: string, code: string, nowMs: number): number | null {
  if (!CODE_SHAPE.test(code)) return null;
  const current = totpStepAt(nowMs);
  const given = Buffer.from(code);
  let matched: number | null = null;
  for (let step = current - WINDOW; step <= current + WINDOW; step++) {
    if (step < 0) continue;
    if (timingSafeEqual(given, Buffer.from(totpCodeAt(secret, step)))) matched = step;
  }
  return matched;
}
