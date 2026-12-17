"use server";

import { z } from "zod";
import { runIntegrityCheck, setExtensionsSafeMode, type IntegrityResult } from "@ecom/core";
import { getDb } from "@ecom/db";
import { ValidationError } from "@ecom/shared";
import { integrityLocation } from "@/lib/system";
import { withPermission } from "@/lib/session";

/**
 * Cele două scrieri ale ecranelor «Sistem» (Faza 19), ambele cu `settings.security.write` (Owner): modul sigur al extensiilor și
 * «Verifică acum» pentru integritate. Serviciile din `@ecom/core` verifică permisiunea încă o dată și scriu starea și auditul în
 * aceeași tranzacție. Nu există nicio acțiune care încarcă, scrie sau șterge fișiere de extensii din browser.
 */
const safeModeInput = z.object({ enabled: z.boolean() }).strict();

export type SafeModeResult = { ok: true; changed: boolean };

export const setSafeModeAction = withPermission(
  "settings.security.write",
  async (raw: unknown, subject): Promise<SafeModeResult> => {
    const parsed = safeModeInput.safeParse(raw);
    if (!parsed.success) throw new ValidationError("cerere invalidă");
    const { changed } = await getDb().$transaction((tx) =>
      setExtensionsSafeMode(tx, subject, parsed.data.enabled),
    );
    return { ok: true, changed };
  },
  { action: "system.extensions_safe_mode", entity: "setting" },
);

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
