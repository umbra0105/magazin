"use server";

import { z } from "zod";
import { MarketingError, type SaveMarketingSettingsResult } from "@ecom/core";
import { getMarketingAdmin, newsletterAdminEnabled } from "@/lib/marketing";
import { productFailure } from "@/lib/product-action-support";
import { withPermission } from "@/lib/session";

/**
 * Acțiunile ecranului «Abonați» (Faza 17c). Cer `marketing.manage`, verificat aici ȘI în serviciu; cu funcția oprită nu fac nimic.
 * Jurnalul primește doar id-ul abonatului și starea, niciodată adresa.
 */
const id = z.string().min(1).max(64);
const META = { entity: "newsletter_subscriber" } as const;

const failure = (error: unknown) =>
  error instanceof MarketingError
    ? { ok: false as const, code: error.code }
    : productFailure(error);

async function run(work: () => Promise<void>) {
  if (!(await newsletterAdminEnabled())) return { ok: false as const, code: "MARKETING_DISABLED" };
  try {
    await work();
    return { ok: true as const };
  } catch (error) {
    return failure(error);
  }
}

export const unsubscribeSubscriberAction = withPermission(
  "marketing.manage",
  async (input: unknown, subject) =>
    run(() => getMarketingAdmin().unsubscribeSubscriber(subject, z.object({ id }).parse(input).id)),
  { action: "newsletter.unsubscribe", ...META },
);

export const deleteSubscriberAction = withPermission(
  "marketing.manage",
  async (input: unknown, subject) =>
    run(() => getMarketingAdmin().deleteSubscriber(subject, z.object({ id }).parse(input).id)),
  { action: "newsletter.delete", ...META },
);

/** Setările newsletterului: fiecare valoare se validează cu schema ei din registru; se scrie doar ce s-a schimbat. */
export const saveNewsletterSettings = withPermission(
  "marketing.manage",
  async (raw: unknown, subject): Promise<SaveMarketingSettingsResult> => {
    const parsed = z.record(z.string(), z.unknown()).safeParse(raw);
    if (!parsed.success) return { ok: false, errors: { form: "invalid" } };
    const result = await getMarketingAdmin().saveSettings(subject, { newsletter: parsed.data });
    return result.ok
      ? result
      : {
          ok: false,
          errors: Object.fromEntries(
            Object.entries(result.errors).map(([key, code]) => [
              key.replace(/^newsletter\./, ""),
              code,
            ]),
          ),
        };
  },
  { action: "newsletter-settings.update", entity: "setting" },
);
