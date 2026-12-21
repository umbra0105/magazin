"use server";

import { z } from "zod";
import {
  LATE_REPORT_PERMISSION,
  SALES_REPORT_PERMISSION,
  reportRecipientCandidates,
  type SettingKey,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { getAdminWrites } from "@/lib/admin-writes";
import { getSettings } from "@/lib/services";
import { withPermission } from "@/lib/session";

/**
 * Configurarea rapoartelor programate pe email (`/admin/rapoarte/programate`). Cere `settings.write`. Destinatarii sunt doar conturi
 * de personal eligibile pentru raportul respectiv (verificat AICI din nou, pe server; id-uri necunoscute sau neeligibile se
 * refuză, nu se ignoră în tăcere); nu există adrese libere. Scrierea trece prin `AdminWrites` (audit al diferenței) și doar pentru
 * ce s-a schimbat.
 */
const input = z.strictObject({
  salesEnabled: z.boolean(),
  salesFrequency: z.enum(["weekly", "monthly"]),
  salesRecipients: z.array(z.string().min(1).max(64)).max(50),
  lateEnabled: z.boolean(),
  lateRecipients: z.array(z.string().min(1).max(64)).max(50),
});

export type SaveScheduledReportsResult =
  { ok: true } | { ok: false; errors: Record<string, string> };

export const saveScheduledReports = withPermission(
  "settings.write",
  async (raw: unknown, subject): Promise<SaveScheduledReportsResult> => {
    const parsed = input.safeParse(raw);
    if (!parsed.success) return { ok: false, errors: { form: "invalid" } };
    const data = parsed.data;
    const db = getDb();
    const [salesCandidates, lateCandidates] = await Promise.all([
      reportRecipientCandidates(db, SALES_REPORT_PERMISSION),
      reportRecipientCandidates(db, LATE_REPORT_PERMISSION),
    ]);
    const errors: Record<string, string> = {};
    const allowed = (candidates: readonly { userId: string }[], chosen: readonly string[]) =>
      chosen.every((id) => candidates.some((c) => c.userId === id));
    if (!allowed(salesCandidates, data.salesRecipients)) errors["salesRecipients"] = "ineligible";
    if (!allowed(lateCandidates, data.lateRecipients)) errors["lateRecipients"] = "ineligible";
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const next: Array<[SettingKey, unknown]> = [
      ["reports.salesEnabled", data.salesEnabled],
      ["reports.salesFrequency", data.salesFrequency],
      ["reports.salesRecipients", [...new Set(data.salesRecipients)].sort()],
      ["reports.lateEnabled", data.lateEnabled],
      ["reports.lateRecipients", [...new Set(data.lateRecipients)].sort()],
    ];
    const settings = getSettings();
    for (const [key, value] of next) {
      const current = await settings.get(key);
      if (JSON.stringify(current) === JSON.stringify(value)) continue;
      await getAdminWrites().updateSetting(
        { key, value },
        { id: subject.userId, label: subject.email },
      );
    }
    return { ok: true };
  },
  { action: "scheduled-reports.update", entity: "setting" },
);
