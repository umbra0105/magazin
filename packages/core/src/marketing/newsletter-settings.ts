import type { Db } from "../db-tx";
import { getSettingSchema, type SettingGroupValue } from "../settings/registry";

/**
 * Setările newsletterului (Faza 17c) citite direct din bază (fără cache), pentru servicii, joburi și emailul trimis din worker: ce e
 * salvat acum hotărăște ce se întâmplă. O valoare lipsă sau stricată cade pe cea implicită din registru. Funcția (flag-ul
 * `newsletter`) se citește separat: `featureOn`. Dezabonarea nu depinde de nimic de aici.
 */
export type NewsletterSettings = SettingGroupValue<"newsletter"> & { featureOn: boolean };

const NAMES = [
  "confirmationDays",
  "confirmationResendHours",
  "welcomeEnabled",
  "welcomePercentBps",
  "welcomeValidityDays",
  "welcomeMinSubtotalMinor",
  "signupPerIpPerHour",
  "signupPerEmailPerDay",
  "signupUnknownIpPerHour",
] as const;

export function newsletterSettingsFrom(
  rows: ReadonlyMap<string, unknown>,
  featureOn: boolean,
): NewsletterSettings {
  const values = Object.fromEntries(
    NAMES.map((name) => {
      const key = `newsletter.${name}`;
      const schema = getSettingSchema(key)!;
      const parsed = rows.has(key) ? schema.safeParse(rows.get(key)) : null;
      return [name, parsed?.success ? parsed.data : schema.parse(undefined)];
    }),
  ) as SettingGroupValue<"newsletter">;
  return { ...values, featureOn };
}

export async function readNewsletterSettings(db: Db): Promise<NewsletterSettings> {
  const [rows, flag] = await Promise.all([
    db.setting.findMany({ where: { group: "newsletter" }, select: { key: true, value: true } }),
    db.featureFlag.findUnique({ where: { key: "newsletter" }, select: { enabled: true } }),
  ]);
  return newsletterSettingsFrom(
    new Map(rows.map((row) => [row.key, row.value])),
    flag?.enabled === true,
  );
}
