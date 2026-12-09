import { loadEnv } from "@ecom/config";
import {
  NewsletterService,
  applyCheckoutOptIn,
  readNewsletterSettings,
  resolveClientIp,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { headers } from "next/headers";
import { getCounterStore, getSettings } from "./services";

/**
 * Serviciul newsletterului (Faza 17c), cu dependențele aplicației. Setările și flag-ul se citesc din baza de date la fiecare
 * apel, deci oprirea funcției se aplică imediat. Dezabonarea nu depinde de ele.
 */
export const getNewsletterService = (): NewsletterService =>
  new NewsletterService({
    db: getDb(),
    counter: getCounterStore(),
    appKey: loadEnv().APP_KEY,
    now: () => new Date(),
    readSettings: () => readNewsletterSettings(getDb()),
  });

/**
 * Bifa «oferte și noutăți» de la comandă, aplicată după plasarea ei (Faza 17c): citește emailul și contul de pe comanda DEJA
 * plasată, nu din cererea clientului. Nu aruncă niciodată și nu atinge comanda.
 */
export async function subscribeFromPlacedOrder(orderId: string): Promise<void> {
  try {
    const db = getDb();
    const order = await db.order.findUnique({
      where: { id: orderId },
      select: { customerId: true, email: true },
    });
    if (!order) return;
    const [settings, auth] = await Promise.all([
      readNewsletterSettings(db),
      getSettings().getGroup("auth"),
    ]);
    const ip = resolveClientIp(await headers(), auth.trustedProxyHops);
    await applyCheckoutOptIn(db, getNewsletterService(), {
      customerId: order.customerId,
      email: order.email,
      ip,
      now: new Date(),
      settings,
    });
  } catch {
    // o eroare aici nu are voie să strice o comandă plasată; `applyCheckoutOptIn` își loghează deja erorile
  }
}

/** Dacă bifa se oferă la comandă: funcția pornită și clientul (dacă are cont) nu e deja abonat. */
export async function offerNewsletterAtCheckout(customerId: string | null): Promise<boolean> {
  const db = getDb();
  const settings = await readNewsletterSettings(db);
  if (!settings.featureOn) return false;
  if (!customerId) return true;
  const preference = await db.customerPreference.findUnique({
    where: { userId: customerId },
    select: { marketingOptIn: true },
  });
  return preference?.marketingOptIn !== true;
}
