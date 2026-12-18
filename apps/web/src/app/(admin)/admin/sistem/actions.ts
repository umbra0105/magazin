"use server";

import { runIntegrityCheck, type IntegrityResult } from "@ecom/core";
import { getDb } from "@ecom/db";
import { integrityLocation } from "@/lib/system";
import { withPermission } from "@/lib/session";

/**
 * Scrierea ecranului «Sistem» → «Actualizări» (Faza 19): «Verifică acum» pentru integritate, cu `settings.security.write`
 * (Owner). Serviciul din `@ecom/core` verifică permisiunea încă o dată și scrie starea și auditul în aceeași tranzacție.
 */

export type IntegrityActionResult = { ok: true; result: IntegrityResult };

export const checkIntegrityAction = withPermission(
  "settings.security.write",
  async (_raw: unknown, subject): Promise<IntegrityActionResult> => {
    const result = await getDb().$transaction((tx) =>
      runIntegrityCheck(tx, subject, integrityLocation()),
    );
    return { ok: true, result };
  },
  { action: "system.integrity_checked", entity: "setting" },
);
