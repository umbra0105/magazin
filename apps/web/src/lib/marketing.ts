import { MarketingAdminService, type SettingKey } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getAdminWrites, getAudit } from "./admin-writes";
import { getFeatureFlags } from "./services";

/** Administrarea abonaților și a coșului abandonat (Faza 17c). Drepturile se verifică în serviciu; scrierile se auditează. */
export const newsletterAdminEnabled = (): Promise<boolean> =>
  getFeatureFlags().isEnabled("newsletter");
export const abandonedCartEnabled = (): Promise<boolean> =>
  getFeatureFlags().isEnabled("abandonedCart");

export const getMarketingAdmin = (): MarketingAdminService =>
  new MarketingAdminService({
    db: getDb(),
    audit: getAudit(),
    updateSetting: async (key: SettingKey, value, subject) => {
      await getAdminWrites().updateSetting(
        { key, value },
        { id: subject.userId, label: subject.email },
      );
    },
  });
