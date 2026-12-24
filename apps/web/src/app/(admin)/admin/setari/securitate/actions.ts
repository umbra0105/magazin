"use server";

import { z } from "zod";
import { can, saveSecuritySettings, type PermissionKey, type SaveSecurityResult } from "@ecom/core";
import { isErrorWithCode } from "@ecom/shared";
import { getAdminWrites } from "@/lib/admin-writes";
import { getSettings } from "@/lib/services";
import { withPermission } from "@/lib/session";

/**
 * Salvarea ecranului «Securitate», cu `settings.security.write`. Validarea și regulile sunt în `@ecom/core`; scrierea trece
 * prin `AdminWrites` (verifică din nou permisiunea și scrie în jurnal valoarea veche și pe cea nouă).
 */
// lista de domenii e singurul câmp lung (cel mult 50 de nume de câte 253 de caractere)
const input = z.record(z.string().max(80), z.union([z.string().max(14_000), z.boolean()]));

export const saveSecurity = withPermission(
  "settings.security.write",
  async (
    raw: unknown,
    subject,
  ): Promise<SaveSecurityResult | { ok: false; needsTwoFactor: true }> => {
    const parsed = input.safeParse(raw);
    if (!parsed.success) return { ok: false, errors: {} };
    const actor = {
      id: subject.userId,
      label: subject.email,
      can: (permission: PermissionKey) => can(subject, permission),
    };
    try {
      return await saveSecuritySettings(
        {
          read: (key) => getSettings().get(key),
          write: async (key, value) => {
            await getAdminWrites().updateSetting({ key, value }, actor);
          },
        },
        parsed.data,
      );
    } catch (error) {
      if (!isErrorWithCode(error, "TWO_FACTOR_NEEDED_FIRST")) throw error;
      return { ok: false, needsTwoFactor: true };
    }
  },
  { action: "security-settings.update", entity: "setting" },
);
