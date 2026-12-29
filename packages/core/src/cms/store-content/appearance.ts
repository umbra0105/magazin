import type { AdminWrites, SettingActor } from "../../admin/admin-writes";
import { themeContentSchema } from "../../branding/theme-style";
import type { SettingsService } from "../../settings/settings-service";

/**
 * Antetul, subsolul și logo-ul, din aceleași setări pe care le scrie ecranul «Aspect»: nu există o a doua copie, deci
 * ce se schimbă într-un loc se vede și în celălalt.
 */
export const THEME_FIELDS = [
  "logoMediaId",
  "logoOnDarkMediaId",
  "headerCtaLabel",
  "headerCtaHref",
  "footerIntro",
  "footerNavTitle",
  "footerInfoTitle",
  "footerLegalTitle",
] as const;

export const CHROME_FIELDS = [...THEME_FIELDS, "tagline"] as const;
export type ChromeField = (typeof CHROME_FIELDS)[number];

export const LOGO_FIELDS: readonly ChromeField[] = ["logoMediaId", "logoOnDarkMediaId"];

/** `null` doar la logo-uri (fără fotografie). */
export type ChromeValues = Record<ChromeField, string | null>;

export interface StoreAppearance {
  read(): Promise<ChromeValues>;
  /** Scrie doar ce diferă, prin scrierile din admin (cu jurnal). */
  write(patch: Partial<ChromeValues>, actor: SettingActor): Promise<void>;
}

export function createStoreAppearance(deps: {
  settings: SettingsService;
  writes: Pick<AdminWrites, "updateSetting">;
}): StoreAppearance {
  const { settings, writes } = deps;

  const read = async (): Promise<ChromeValues> => {
    const [theme, general] = await Promise.all([
      settings.getGroup("themeContent"),
      settings.getGroup("general"),
    ]);
    return { ...theme.values, tagline: general.storeTagline };
  };

  return {
    read,
    async write(patch, actor) {
      const current = await read();
      const changed = THEME_FIELDS.filter(
        (field) => patch[field] !== undefined && patch[field] !== current[field],
      );
      if (changed.length > 0) {
        const theme = Object.fromEntries(THEME_FIELDS.map((field) => [field, current[field]]));
        const value = themeContentSchema.parse({
          ...theme,
          ...Object.fromEntries(changed.map((field) => [field, patch[field]])),
        });
        await writes.updateSetting({ key: "themeContent.values", value }, actor);
      }
      if (typeof patch.tagline === "string" && patch.tagline !== current.tagline) {
        await writes.updateSetting({ key: "general.storeTagline", value: patch.tagline }, actor);
      }
    },
  };
}
