"use server";

import { z } from "zod";
import { getAdminWrites } from "@/lib/admin-writes";
import { getKitService } from "@/lib/cms-admin";
import { productFailure as failure } from "@/lib/product-action-support";
import { withPermission } from "@/lib/session";

/**
 * Kitul de aspect din admin. Aplicarea și dezactivarea cer `settings.write` aici și `content.write` în serviciu (care
 * scrie conținutul ca ciornă și înregistrează în audit); câmpurile kitului sunt setări obișnuite.
 */
const META = { entity: "setting" } as const;

export const applyKit = withPermission(
  "settings.write",
  async (input: unknown, subject) => {
    try {
      const result = await getKitService().apply(subject, input);
      return { ok: true as const, result };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "kit.apply", ...META },
);

export const deactivateKit = withPermission(
  "settings.write",
  async (_input: unknown, subject) => {
    try {
      await getKitService().deactivate(subject);
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "kit.deactivate", ...META },
);

const kitSettings = z.strictObject({
  serviceArea: z.string(),
  quoteLabel: z.string(),
  shopTitle: z.string(),
  shopDescription: z.string(),
});

export const saveKitSettings = withPermission(
  "settings.write",
  async (input: unknown, subject) => {
    try {
      const writes = getAdminWrites();
      const actor = { id: subject.userId, label: subject.email };
      for (const [name, value] of Object.entries(kitSettings.parse(input))) {
        await writes.updateSetting({ key: `kit.${name}`, value: value.trim() }, actor);
      }
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "setting.update", ...META },
);
