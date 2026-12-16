/**
 * Codul de instalare și sesiunea asistentului `/install` (Faza 18c). Cine ajunge primul la adresa unui magazin nou nu poate
 * prelua asistentul fără `INSTALL_CODE` din `.env`. Codul se compară în timp constant, încercările sunt limitate, iar după un
 * cod corect browserul primește un token semnat, scurt, care NU conține codul.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { INSTALL_COOKIE_SECONDS } from "@ecom/shared/cookies";
import { RateLimitedError } from "../auth/auth-guard";
import type { CounterStore } from "../auth/counter-store";
import { deriveKey } from "../crypto/cipher";

export const MIN_INSTALL_CODE_LENGTH = 24;
export const INSTALL_SESSION_TTL_SECONDS = INSTALL_COOKIE_SECONDS;
export const INSTALL_CODE_MAX_PER_IP = 5;
export const INSTALL_CODE_MAX_TOTAL = 30;
const ATTEMPT_WINDOW_SECONDS = 15 * 60;
const SESSION_KEY_LABEL = "ecom/install-session/v1";

export type InstallCodeConfig =
  { status: "ok"; code: string } | { status: "absent" } | { status: "invalid" };

/** `INSTALL_CODE` din mediu. Nu intră în schema generală a mediului: o valoare greșită nu are voie să oprească magazinul. */
export function readInstallCode(raw: string | undefined): InstallCodeConfig {
  const code = (raw ?? "").trim();
  if (code === "") return { status: "absent" };
  return code.length < MIN_INSTALL_CODE_LENGTH ? { status: "invalid" } : { status: "ok", code };
}

/** În producție asistentul cere mereu un cod valid; în dezvoltare și în teste, doar dacă variabila e pusă. */
export function isCodeRequired(config: InstallCodeConfig, production: boolean): boolean {
  return production || config.status !== "absent";
}

const digest = (value: string): Buffer => createHash("sha256").update(value, "utf8").digest();

export function codeMatches(expected: string, given: string): boolean {
  return timingSafeEqual(digest(expected), digest(given));
}

interface SessionKeys {
  appKey: string;
  /** Codul curent: la schimbarea lui, sesiunile vechi nu mai sunt valabile. */
  code: string;
  now: number;
}

function sessionMac({ appKey, code }: SessionKeys, payload: string): string {
  return createHmac("sha256", deriveKey(appKey, SESSION_KEY_LABEL))
    .update(`${payload}.${digest(code).toString("hex")}`)
    .digest("base64url");
}

/** `emis.expiră.semnătură`. */
export function signInstallSession(input: SessionKeys): string {
  const payload = `${input.now}.${input.now + INSTALL_SESSION_TTL_SECONDS * 1000}`;
  return `${payload}.${sessionMac(input, payload)}`;
}

/** Momentul emiterii unui token valabil (semnătură bună, neexpirat), altfel `null`. */
export function sessionIssuedAt(token: string | undefined, input: SessionKeys): number | null {
  const parts = /^(\d{1,15})\.(\d{1,15})\.([A-Za-z0-9_-]{43})$/.exec(token ?? "");
  if (!parts) return null;
  const [, issued, expires, mac] = parts as unknown as [string, string, string, string];
  if (!codeMatches(sessionMac(input, `${issued}.${expires}`), mac)) return null;
  return input.now < Number(expires) ? Number(issued) : null;
}

/**
 * O încercare de cod. Numără ÎNAINTE de comparație (cererile simultane nu trec peste limită); un cod corect șterge
 * încercările adresei. Fără adresă de încredere rămâne doar limita globală, ca un străin să nu blocheze instalatorul cu 5
 * cereri.
 */
export async function checkInstallCode(input: {
  store: CounterStore;
  expected: string;
  given: string;
  ip: string | null;
}): Promise<boolean> {
  const { store, expected, given, ip } = input;
  const ipKey = `install-code:ip:${ip ?? "-"}`;
  const perIp = ip ? INSTALL_CODE_MAX_PER_IP : INSTALL_CODE_MAX_TOTAL;
  const own = await store.increment(ipKey, ATTEMPT_WINDOW_SECONDS);
  if (own.count > perIp) throw new RateLimitedError(own.ttlSeconds);
  const total = await store.increment("install-code:all", ATTEMPT_WINDOW_SECONDS);
  if (total.count > INSTALL_CODE_MAX_TOTAL) throw new RateLimitedError(total.ttlSeconds);
  if (!codeMatches(expected, given)) return false;
  await store.delete(ipKey);
  return true;
}
