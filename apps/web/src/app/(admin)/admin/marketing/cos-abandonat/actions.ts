"use server";

import { z } from "zod";
import type { SaveMarketingSettingsResult } from "@ecom/core";
import { getMarketingAdmin } from "@/lib/marketing";
import { withPermission } from "@/lib/session";

/** Setările coșului abandonat (Faza 17c): cer `marketing.manage`, verificat aici ȘI în serviciu; scrierile se auditează. */
export const saveAbandonedCartSettings = withPermission(
  "marketing.manage",
  async (raw: unknown, subject): Promise<SaveMarketingSettingsResult> => {
    const parsed = z.record(z.string(), z.unknown()).safeParse(raw);
    if (!parsed.success) return { ok: false, errors: { form: "invalid" } };
    const result = await getMarketingAdmin().saveSettings(subject, { abandonedCart: parsed.data });
    return result.ok
      ? result
      : {
          ok: false,
          errors: Object.fromEntries(
            Object.entries(result.errors).map(([key, code]) => [
              key.replace(/^abandonedCart\./, ""),
              code,
            ]),
          ),
        };
  },
  { action: "abandoned-cart-settings.update", entity: "setting" },
);
