import { AnalyticsAdminService, type SettingKey } from "@ecom/core";
import { getAdminWrites } from "./admin-writes";
import { getFeatureFlags, getSettings } from "./services";

/** Setarea Google Analytics 4 din administrare (Faza 17d). Drepturile se verifică în serviciu; scrierea se auditează prin setare. */
export const analyticsAdminEnabled = (): Promise<boolean> =>
  getFeatureFlags().isEnabled("analytics");

export const getAnalyticsAdmin = (): AnalyticsAdminService =>
  new AnalyticsAdminService({
    readMeasurementId: async () => (await getSettings().getGroup("analytics")).measurementId,
    isEnabled: analyticsAdminEnabled,
    updateSetting: async (key: SettingKey, value, subject) => {
      await getAdminWrites().updateSetting(
        { key, value },
        { id: subject.userId, label: subject.email },
      );
    },
  });
