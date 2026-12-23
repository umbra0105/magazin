"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  StockMaintenance,
  readDemoGuardEnv,
  readOblioDemoStockMode,
  writeOblioDemoStockMode,
  type ManagementRef,
  type OblioSyncResult,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { IntegrationError } from "@ecom/shared";
import { getAdminWrites, getAudit } from "@/lib/admin-writes";
import { getInvoicingConfig } from "@/lib/invoicing";
import { getOblioStockSync } from "@/lib/oblio-stock";
import { getSettings } from "@/lib/services";
import { withPermission } from "@/lib/session";

/**
 * Stocul din Oblio: citire manuală, alegerea gestiunilor și, DOAR în dezvoltare, stocul DEMO. Toate cer `inventory.write`;
 * rezultatele sunt doar text și numere.
 */
const PERMISSION = "inventory.write";
const PATH = "/admin/produse/stoc/sincronizare";

export const syncOblioStockNow = withPermission(
  PERMISSION,
  async (_input: unknown, subject): Promise<OblioSyncResult> => {
    const result = await getOblioStockSync().run({ userId: subject.userId, email: subject.email });
    revalidatePath(PATH);
    return result;
  },
  { action: "stock.sync.apply", entity: "stock_snapshot" },
);

export type ManagementsResult =
  { ok: true; managements: ManagementRef[] } | { ok: false; message: string };

export const readOblioManagements = withPermission(
  PERMISSION,
  async (): Promise<ManagementsResult> => {
    try {
      const account = await getInvoicingConfig().oblioAccount();
      if (!account) {
        return { ok: false, message: "Completează întâi contul Oblio în Setări → Facturare." };
      }
      return { ok: true, managements: await account.listManagements() };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof IntegrationError ? error.message : "Citirea din Oblio a eșuat.",
      };
    }
  },
  { action: "stock.sync.managements.read", entity: "setting" },
);

const managementsForm = z.strictObject({
  managements: z
    .array(
      z.strictObject({
        workStation: z.string().max(100),
        management: z.string().min(1).max(100),
      }),
    )
    .max(20),
});

export const saveOblioReadManagements = withPermission(
  PERMISSION,
  async (raw: unknown, subject): Promise<{ ok: boolean }> => {
    const parsed = managementsForm.safeParse(raw);
    if (!parsed.success) return { ok: false };
    await getAdminWrites().updateSetting(
      { key: "inventory.oblioReadManagements", value: parsed.data.managements },
      { id: subject.userId, label: subject.email },
    );
    revalidatePath(PATH);
    return { ok: true };
  },
  { action: "stock.sync.managements.update", entity: "setting" },
);

export const setOblioDemoStock = withPermission(
  PERMISSION,
  async (raw: unknown, subject): Promise<{ ok: boolean }> => {
    const parsed = z.strictObject({ mode: z.enum(["off", "on", "fail"]) }).safeParse(raw);
    if (!parsed.success) return { ok: false };
    const env = readDemoGuardEnv();
    try {
      const before = await readOblioDemoStockMode(getDb(), env);
      await writeOblioDemoStockMode(getDb(), env, parsed.data.mode);
      await getAudit().record({
        actorId: subject.userId,
        actorLabel: subject.email,
        action: "stock.sync.demo",
        entity: "setting",
        before: { mode: before },
        after: { mode: parsed.data.mode },
      });
    } catch (error) {
      if (error instanceof IntegrationError) return { ok: false };
      throw error;
    }
    revalidatePath(PATH);
    return { ok: true };
  },
  { action: "stock.sync.demo", entity: "setting" },
);

/**
 * DEMO: rulează verificarea de prospețime ca și cum ar fi trecut pragul de ore fără o citire reușită, ca alerta să poată fi
 * văzută fără să aștepți. Doar în dezvoltare și doar cu stocul DEMO pornit.
 */
export const simulateStaleStock = withPermission(
  PERMISSION,
  async (): Promise<{ ok: boolean; alerts: number }> => {
    if ((await readOblioDemoStockMode(getDb(), readDemoGuardEnv())) === "off") {
      return { ok: false, alerts: 0 };
    }
    const { snapshotStaleHours } = await getSettings().getGroup("inventory");
    const later = new Date(Date.now() + (snapshotStaleHours + 1) * 3_600_000);
    const result = await new StockMaintenance({
      db: getDb(),
      audit: getAudit(),
      now: () => later,
    }).checkSnapshotFreshness({ staleHours: snapshotStaleHours });
    revalidatePath(PATH);
    return { ok: true, alerts: result.alerts };
  },
  { action: "stock.sync.demo", entity: "warehouse" },
);
