import { headers } from "next/headers";
import { DiscountAttemptGuard, resolveClientIp, type CartOwner } from "@ecom/core";
import { getCounterStore, getSettings } from "./services";

/**
 * Limita de coduri de reducere greșite pentru cererea curentă (Faza 17a): pe adresa IP și pe coș. `allowed()` se întreabă
 * înainte de a căuta un cod; `recordFailure()` după un refuz.
 */
export async function discountAttempts(owner: CartOwner) {
  const settings = getSettings();
  const [auth, limits, requestHeaders] = await Promise.all([
    settings.getGroup("auth"),
    settings.getGroup("discounts"),
    headers(),
  ]);
  const guard = new DiscountAttemptGuard(getCounterStore(), limits);
  const source = {
    ip: resolveClientIp(requestHeaders, auth.trustedProxyHops),
    session: owner.kind === "user" ? `user:${owner.userId}` : `guest:${owner.token ?? "none"}`,
  };
  return {
    allowed: () => guard.allowed(source),
    recordFailure: () => guard.recordFailure(source),
  };
}
