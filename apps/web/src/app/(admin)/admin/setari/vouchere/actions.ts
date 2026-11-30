"use server";

import { z } from "zod";
import { getSettingSchema, type SettingKey } from "@ecom/core";
import { DomainError, getLogger } from "@ecom/shared";
import { getAdminWrites } from "@/lib/admin-writes";
import { getFeatureFlags, getSettings } from "@/lib/services";
import { withPermission } from "@/lib/session";
import { getVoucherAdminService } from "@/lib/voucher-admin-wiring";
import { parseDenominations } from "@/lib/voucher-denominations";
import { getMessages } from "@/messages";

/**
 * Setările voucherelor cadou (`/admin/setari/vouchere`, Faza 15c). Cer `vouchers.configure`; fiecare valoare trece prin schema
 * ei din registrul de setări, iar scrierea prin `AdminWrites` (audit al diferenței). Tratamentul TVA poate fi gol sau «voucher cu
 * utilizare unică»; nu are valoare implicită și niciun seed nu îl scrie.
 */
const input = z.strictObject({
  taxMode: z.enum(["", "single_purpose"]),
  validityDays: z.string().max(10),
  expiryWarningDays: z.string().max(10),
  denominations: z.string().max(400),
  codePrefix: z.string().max(20),
  consentText: z.string().max(2_000),
  attemptWindowMinutes: z.string().max(10),
  attemptsPerIp: z.string().max(10),
  attemptsPerSession: z.string().max(10),
});

export type SaveVoucherSettingsResult =
  { ok: true } | { ok: false; errors: Record<string, string> };

const integer = (text: string): number | null =>
  /^\d{1,9}$/.test(text.trim()) ? Number(text.trim()) : null;

export const saveVoucherSettings = withPermission(
  "vouchers.configure",
  async (raw: unknown, subject): Promise<SaveVoucherSettingsResult> => {
    const parsed = input.safeParse(raw);
    if (!parsed.success || !(await getFeatureFlags().isEnabled("vouchers"))) {
      return { ok: false, errors: { form: "invalid" } };
    }
    const data = parsed.data;
    const next: Array<[string, SettingKey, unknown]> = [
      ["validityDays", "vouchers.validityDays", integer(data.validityDays)],
      ["expiryWarningDays", "vouchers.expiryWarningDays", integer(data.expiryWarningDays)],
      ["denominations", "vouchers.denominations", parseDenominations(data.denominations)],
      ["codePrefix", "vouchers.codePrefix", data.codePrefix.trim().toUpperCase()],
      ["consentText", "vouchers.consentText", data.consentText.trim()],
      ["attemptWindowMinutes", "vouchers.attemptWindowMinutes", integer(data.attemptWindowMinutes)],
      ["attemptsPerIp", "vouchers.attemptsPerIp", integer(data.attemptsPerIp)],
      ["attemptsPerSession", "vouchers.attemptsPerSession", integer(data.attemptsPerSession)],
      // poarta fiscală vine ultima: voucherele nu se deschid cu reguli salvate pe jumătate
      ["taxMode", "vouchers.taxMode", data.taxMode === "" ? null : data.taxMode],
    ];
    const errors: Record<string, string> = {};
    for (const [field, key, value] of next) {
      const schema = getSettingSchema(key);
      if (!schema || !schema.safeParse(value).success) errors[field] = "invalid";
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };

    const settings = getSettings();
    for (const [, key, value] of next) {
      const current = await settings.get(key);
      if (JSON.stringify(current) === JSON.stringify(value)) continue;
      await getAdminWrites().updateSetting(
        { key, value },
        { id: subject.userId, label: subject.email },
      );
    }
    return { ok: true };
  },
  { action: "voucher-settings.update", entity: "setting" },
);

export type ActivateVoucherSaleResult = { ok: true } | { ok: false; message: string };

export const activateVoucherSale = withPermission(
  "vouchers.configure",
  async (_raw: unknown, subject): Promise<ActivateVoucherSaleResult> => {
    const m = getMessages().admin.vouchers.settings;
    if (!(await getFeatureFlags().isEnabled("vouchers"))) return { ok: false, message: m.failed };
    try {
      await getVoucherAdminService().activateSale(subject, {
        title: m.productTitle,
        optionName: m.optionName,
        valueLabel: m.valueLabel,
      });
      return { ok: true };
    } catch (error) {
      if (error instanceof DomainError) return { ok: false, message: error.message };
      getLogger().error({ err: error }, "activarea vânzării de vouchere a eșuat");
      return { ok: false, message: m.failed };
    }
  },
  { action: "voucher.sale.activate", entity: "product" },
);
