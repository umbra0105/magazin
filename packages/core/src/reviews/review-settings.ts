import type { Db } from "../db-tx";
import { getSettingSchema, type SettingGroupValue } from "../settings/registry";

/**
 * Setările recenziilor citite direct din bază (fără cache), pentru joburi și pentru emailul trimis din worker: ce e salvat acum
 * hotărăște dacă mai pleacă o cerere. O valoare lipsă sau stricată cade pe cea implicită din registru. Funcția (flag-ul `reviews`)
 * se citește separat: `featureOn`.
 */
export type ReviewSettingsWithFlag = SettingGroupValue<"reviews"> & { featureOn: boolean };

const NAMES = [
  "requestsEnabled",
  "requestDelayDays",
  "requestMaxAgeDays",
  "unsubscribeValidDays",
  "minCountToShow",
  "pageSize",
  "maxPerCustomerPerDay",
  "maxPerIpPerHour",
  "bodyMinLength",
  "bodyMaxLength",
  "infoText",
  "defaultDisplayName",
] as const;

export function reviewSettingsFrom(
  rows: ReadonlyMap<string, unknown>,
  featureOn: boolean,
): ReviewSettingsWithFlag {
  const values = Object.fromEntries(
    NAMES.map((name) => {
      const key = `reviews.${name}`;
      const schema = getSettingSchema(key)!;
      const parsed = rows.has(key) ? schema.safeParse(rows.get(key)) : null;
      return [name, parsed?.success ? parsed.data : schema.parse(undefined)];
    }),
  ) as SettingGroupValue<"reviews">;
  return { ...values, featureOn };
}

export async function readReviewSettings(db: Db): Promise<ReviewSettingsWithFlag> {
  const [rows, flag] = await Promise.all([
    db.setting.findMany({ where: { group: "reviews" }, select: { key: true, value: true } }),
    db.featureFlag.findUnique({ where: { key: "reviews" }, select: { enabled: true } }),
  ]);
  return reviewSettingsFrom(
    new Map(rows.map((row) => [row.key, row.value])),
    flag?.enabled === true,
  );
}
