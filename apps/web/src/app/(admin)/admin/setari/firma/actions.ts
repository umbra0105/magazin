"use server";

import { planCompanySettings } from "@ecom/core";
import { getAdminWrites } from "@/lib/admin-writes";
import { getSettings } from "@/lib/services";
import { withPermission } from "@/lib/session";

/**
 * Datele firmei din admin (`/admin/setari/firma`, Faza 13). Cere `settings.write`; validarea e comună cu asistentul de
 * instalare (`planCompanySettings`, Faza 18c), iar scrierea trece prin `AdminWrites`: auditul diferenței (doar ce s-a
 * schimbat) și reîmprospătarea vitrinei (subsol, «Cum comanzi», JSON-LD) prin invalidarea cache-ului. Cota de TVA nu se
 * schimbă de aici. Erorile se întorc pe câmp.
 */
export type SaveCompanyResult = { ok: true } | { ok: false; errors: Record<string, string> };

const sameValue = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

export const saveCompanySettings = withPermission(
  "settings.write",
  async (raw: unknown, subject): Promise<SaveCompanyResult> => {
    const plan = planCompanySettings(raw);
    if (!plan.ok) return plan;
    const settings = getSettings();
    for (const [key, value] of plan.writes) {
      const current = await settings.get(key);
      if (sameValue(current, value)) continue;
      await getAdminWrites().updateSetting(
        { key, value },
        { id: subject.userId, label: subject.email },
      );
    }
    return { ok: true };
  },
  { action: "company-settings.update", entity: "setting" },
);
