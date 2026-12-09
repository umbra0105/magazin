import type { Db } from "../db-tx";
import { getSettingSchema, type SettingGroupValue } from "../settings/registry";

/**
 * Setările coșului abandonat (Faza 17c) citite direct din bază (fără cache), pentru job și pentru emailul trimis din worker: ce e
 * salvat acum hotărăște ce pleacă. O valoare lipsă sau stricată cade pe cea implicită din registru. Funcția (flag-ul
 * `abandonedCart`) se citește separat: `featureOn`.
 */
export type AbandonedCartSettings = SettingGroupValue<"abandonedCart"> & { featureOn: boolean };

const NAMES = ["stepsMinutes", "maxCartAgeDays", "minDaysBetweenSeries"] as const;

export function abandonedCartSettingsFrom(
  rows: ReadonlyMap<string, unknown>,
  featureOn: boolean,
): AbandonedCartSettings {
  const values = Object.fromEntries(
    NAMES.map((name) => {
      const key = `abandonedCart.${name}`;
      const schema = getSettingSchema(key)!;
      const parsed = rows.has(key) ? schema.safeParse(rows.get(key)) : null;
      return [name, parsed?.success ? parsed.data : schema.parse(undefined)];
    }),
  ) as SettingGroupValue<"abandonedCart">;
  return { ...values, featureOn };
}

export async function readAbandonedCartSettings(db: Db): Promise<AbandonedCartSettings> {
  const [rows, flag] = await Promise.all([
    db.setting.findMany({ where: { group: "abandonedCart" }, select: { key: true, value: true } }),
    db.featureFlag.findUnique({ where: { key: "abandonedCart" }, select: { enabled: true } }),
  ]);
  return abandonedCartSettingsFrom(
    new Map(rows.map((row) => [row.key, row.value])),
    flag?.enabled === true,
  );
}
