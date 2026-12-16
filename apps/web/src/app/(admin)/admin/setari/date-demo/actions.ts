"use server";

import { removeDemoData, type DemoRemoval } from "@ecom/core";
import { demoDeps } from "@/lib/install";
import { getCounterStore } from "@/lib/services";
import { withPermission } from "@/lib/session";

/**
 * Ștergerea datelor demo create la instalare (Faza 18c). Cere `products.write`: e o ștergere de catalog; audit în serviciu
 * (și pe fiecare produs și categorie, prin serviciile de catalog).
 */
export type RemoveDemoResult = { ok: true; removal: DemoRemoval } | { ok: false; busy: boolean };

const LOCK_SECONDS = 120;

export const removeDemoDataAction = withPermission(
  "products.write",
  async (_raw: unknown, subject): Promise<RemoveDemoResult> => {
    const counters = getCounterStore();
    // o singură ștergere o dată (două file sau doi administratori)
    const lock = await counters.increment("remove-demo", LOCK_SECONDS);
    if (lock.count > 1) return { ok: false, busy: true };
    try {
      return { ok: true, removal: await removeDemoData(demoDeps(), subject) };
    } finally {
      await counters.delete("remove-demo");
    }
  },
  { action: "install.demo_removed", entity: "setting" },
);
