import { getLogger } from "@ecom/shared";
import { setMarketingConsent } from "../account/profile";
import type { Db } from "../db-tx";
import type { NewsletterSettings } from "./newsletter-settings";
import type { NewsletterService } from "./newsletter-service";

/**
 * Bifa «oferte și noutăți» de la comandă (Faza 17c), aplicată DUPĂ plasarea comenzii și în afara tranzacției ei: nu atinge
 * comanda, totalurile sau stocul, iar o eroare aici nu poate strica o comandă deja plasată (se loghează doar felul ei, fără
 * adresă). Clientul cu cont trece prin aceeași cale ca bifa din cont (confirmat direct dacă emailul e verificat, altfel dublu
 * opt-in); oaspetele trece prin înscrierea publică (dublu opt-in, aceleași limite). Cu flag-ul `newsletter` oprit nu face nimic.
 */
export async function applyCheckoutOptIn(
  db: Db,
  service: NewsletterService,
  input: {
    customerId: string | null;
    email: string;
    ip: string | null;
    now: Date;
    settings: NewsletterSettings;
  },
): Promise<void> {
  if (!input.settings.featureOn) return;
  try {
    if (input.customerId) {
      await setMarketingConsent(db, input.customerId, true, input.now, "checkout");
      return;
    }
    await service.subscribe({ email: input.email, source: "checkout" }, { ip: input.ip });
  } catch (error) {
    const { name, code } = error as { name?: unknown; code?: unknown };
    getLogger().warn({ name, code }, "bifa de newsletter de la comandă nu s-a putut aplica");
  }
}
