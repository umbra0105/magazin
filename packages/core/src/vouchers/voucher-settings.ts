import { createHash } from "node:crypto";
import type { Db } from "../db-tx";
import { getSettingSchema, type SettingGroupValue } from "../settings/registry";

/**
 * Setările voucherelor (Faza 15c), citite direct din bază (fără cache), ca regulile de bani să vadă mereu ce e salvat. Nu există
 * `vouchers.enabled`: funcția e flag-ul `vouchers`. Poarta fiscală `vouchers.taxMode` (decizia 5): cât e GOALĂ, un voucher nu se
 * poate nici cumpăra, nici folosi (verificat pe server); listele, raportul și setările rămân vizibile. O valoare lipsă sau
 * stricată cade pe cea implicită, deci `taxMode` blochează.
 *
 * Implementat: `single_purpose` = voucher cumpărat = cupon cu utilizare unică, TVA la vânzare, linie negativă la folosire; activ
 * doar după setarea `taxMode`; de confirmat în scris de contabil.
 */
export const VOUCHER_FEATURE = "vouchers";

export type VoucherSettings = SettingGroupValue<"vouchers"> & {
  /** Flag-ul `vouchers` e pornit: ecranele de administrare există. */
  active: boolean;
  /** Se pot cumpăra vouchere. */
  sellable: boolean;
  /** Se pot folosi vouchere la comandă. */
  redeemable: boolean;
};

const NAMES = [
  "taxMode",
  "validityDays",
  "expiryWarningDays",
  "denominations",
  "codePrefix",
  "consentText",
  "attemptWindowMinutes",
  "attemptsPerIp",
  "attemptsPerSession",
] as const;

export function voucherSettingsFrom(
  rows: ReadonlyMap<string, unknown>,
  featureOn: boolean,
): VoucherSettings {
  const values = Object.fromEntries(
    NAMES.map((name) => {
      const key = `vouchers.${name}`;
      const schema = getSettingSchema(key)!;
      const parsed = rows.has(`vouchers.${name}`) ? schema.safeParse(rows.get(key)) : null;
      return [name, parsed?.success ? parsed.data : schema.parse(undefined)];
    }),
  ) as SettingGroupValue<"vouchers">;
  const usable = featureOn && values.taxMode !== null;
  return { ...values, active: featureOn, sellable: usable, redeemable: usable };
}

export async function readVoucherSettings(db: Db): Promise<VoucherSettings> {
  const [rows, flag] = await Promise.all([
    db.setting.findMany({ where: { group: "vouchers" }, select: { key: true, value: true } }),
    db.featureFlag.findUnique({ where: { key: VOUCHER_FEATURE }, select: { enabled: true } }),
  ]);
  return voucherSettingsFrom(
    new Map(rows.map((row) => [row.key, row.value])),
    flag?.enabled === true,
  );
}

// ---------------------------------------------------------------- bifa legală a voucherului

/** Textul implicit, PROVIZORIU («de confirmat cu avocatul», `INTREBARI-AVOCAT` 14.1). */
export const VOUCHER_CONSENT_DEFAULT_TEXT =
  "Solicit trimiterea imediată a voucherului cadou și am luat la cunoștință că pot cere rambursarea în 14 zile doar cât timp voucherul nu a fost folosit deloc.";
export const VOUCHER_CONSENT_DEFAULT_VERSION = "voucher-provizoriu-1";

export function voucherConsentSnapshot(configuredText: string): { text: string; version: string } {
  const text = configuredText.trim();
  if (text === "") {
    return { text: VOUCHER_CONSENT_DEFAULT_TEXT, version: VOUCHER_CONSENT_DEFAULT_VERSION };
  }
  const digest = createHash("sha256").update(text).digest("hex").slice(0, 10);
  return { text, version: `text-${digest}` };
}
