"use server";

import { z } from "zod";
import { analyticsAdminEnabled, getAnalyticsAdmin } from "@/lib/analytics-admin";
import { withPermission } from "@/lib/session";

/** Salvarea ID-ului GA4 (Faza 17d). Cere `marketing.manage`, verificat aici ȘI în serviciu; cu funcția oprită nu face nimic. */
export const saveMeasurementIdAction = withPermission(
  "marketing.manage",
  async (raw: unknown, subject): Promise<{ ok: true } | { ok: false; error: string }> => {
    const parsed = z.object({ measurementId: z.string().max(100) }).safeParse(raw);
    if (!parsed.success) return { ok: false, error: "invalid" };
    if (!(await analyticsAdminEnabled())) return { ok: false, error: "disabled" };
    return getAnalyticsAdmin().saveMeasurementId(subject, parsed.data.measurementId);
  },
  { action: "analytics-settings.update", entity: "setting" },
);
