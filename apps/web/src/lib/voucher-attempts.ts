import { headers } from "next/headers";
import {
  VoucherAttemptGuard,
  readVoucherSettings,
  resolveClientIp,
  type CartOwner,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getCounterStore, getSettings } from "./services";

/**
 * Limita de încercări de coduri de voucher pentru cererea curentă (Faza 15c): pe adresa IP și pe sesiunea de cumpărături.
 * `allowed()` se întreabă înainte de a verifica un cod; `recordFailure()` după un cod greșit.
 */
export async function voucherAttempts(owner: CartOwner) {
  const [auth, settings, requestHeaders] = await Promise.all([
    getSettings().getGroup("auth"),
    readVoucherSettings(getDb()),
    headers(),
  ]);
  const guard = new VoucherAttemptGuard(getCounterStore(), settings);
  const source = {
    ip: resolveClientIp(requestHeaders, auth.trustedProxyHops),
    session: owner.kind === "user" ? `user:${owner.userId}` : `guest:${owner.token ?? "none"}`,
  };
  return {
    allowed: () => guard.allowed(source),
    recordFailure: () => guard.recordFailure(source),
  };
}
