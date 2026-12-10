import { FeedAdminService, type SettingKey } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getAdminWrites, getAudit } from "./admin-writes";
import { getFeedService } from "./feed";
import { getSettings } from "./services";

/** Administrarea feed-ului Merchant (Faza 17d). Drepturile se verifică în serviciu; scrierile se auditează. */
export const getFeedAdmin = (): FeedAdminService =>
  new FeedAdminService({
    db: getDb(),
    audit: getAudit(),
    feed: getFeedService(),
    readSettings: async () => {
      const feed = await getSettings().getGroup("feed");
      return {
        maxPriceMinor: feed.maxPriceMinor,
        cacheMinutes: feed.cacheMinutes,
        includeDigital: feed.includeDigital,
      };
    },
    updateSetting: async (key: SettingKey, value, subject) => {
      await getAdminWrites().updateSetting(
        { key, value },
        { id: subject.userId, label: subject.email },
      );
    },
  });
