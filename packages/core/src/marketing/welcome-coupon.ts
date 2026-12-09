import type { Db } from "../db-tx";
import { createInternalPercentCoupon } from "../discounts/internal-discount";
import { enqueueDispatches } from "../email/dispatch";
import { NEWSLETTER_WELCOME_TEMPLATE } from "./newsletter-email";
import type { NewsletterSettings } from "./newsletter-settings";

/**
 * Cuponul de bun venit (Faza 17c): UN SINGUR cupon pe abonat, creat la PRIMA confirmare, prin serviciul intern al cupoanelor din
 * 17a (unic, o singură folosire, doar prima comandă, cu termen). `NewsletterWelcomeCoupon` e unic pe abonat și pe cupon, iar
 * rândul abonatului se blochează cât timp se decide, deci o cerere simultană nu poate crea al doilea. Emailul pleacă prin coadă;
 * în outbox stă doar identificatorul abonatului: codul se citește din baza de date în momentul trimiterii, deci nu stă în
 * Redis, în loguri sau în audit.
 */
const DAY_MS = 86_400_000;

export async function issueWelcomeCoupon(
  tx: Db,
  subscriber: { id: string; email: string },
  settings: NewsletterSettings,
  now: Date,
): Promise<{ issued: boolean }> {
  if (!settings.featureOn || !settings.welcomeEnabled) return { issued: false };
  await tx.$queryRaw`SELECT id FROM newsletter_subscriber WHERE id = ${subscriber.id} FOR UPDATE`;
  const existing = await tx.newsletterWelcomeCoupon.findUnique({
    where: { subscriberId: subscriber.id },
    select: { id: true },
  });
  if (existing) return { issued: false };
  const coupon = await createInternalPercentCoupon(tx, {
    name: "Bun venit (newsletter)",
    codePrefix: "BV",
    percentBps: settings.welcomePercentBps,
    minSubtotalMinor: settings.welcomeMinSubtotalMinor,
    endsAt: new Date(now.getTime() + settings.welcomeValidityDays * DAY_MS),
    firstOrderOnly: true,
    usageLimit: 1,
    usageLimitPerCustomer: 1,
    notForDiscountedGroups: true,
  });
  await tx.newsletterWelcomeCoupon.create({
    data: { subscriberId: subscriber.id, discountId: coupon.id },
  });
  await enqueueDispatches(tx, [
    {
      template: NEWSLETTER_WELCOME_TEMPLATE,
      eventKey: `newsletter-welcome:${subscriber.id}`,
      recipient: subscriber.email,
      audience: "customer",
      data: { subscriberId: subscriber.id },
    },
  ]);
  return { issued: true };
}
