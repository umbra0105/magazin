import {
  ContentPackageService,
  MediaUploadGuard,
  type ContentPackageHandlerDeps,
} from "@ecom/core";
import { getDb } from "@ecom/db";
import { loadEnv } from "@ecom/config";
import { getAdminWrites, getAudit } from "./admin-writes";
import { getMenuService, getPageService, getPortfolioService } from "./cms-admin";
import { getMediaService } from "./media";
import { portfolioEnabled } from "./portfolio";
import { getCounterStore, getSettings } from "./services";
import { getCurrentSubject } from "./session";

const imageLimits = async () => {
  const media = await getSettings().getGroup("media");
  return { allowedMimeTypes: media.allowedMimeTypes, maxInputPixels: media.maxInputPixels };
};

/** Încărcarea unui pachet de conținut: aceleași servicii ca în administrare (permisiuni, validare, jurnal). */
export function getContentPackageDeps(): ContentPackageHandlerDeps {
  return {
    getSubject: getCurrentSubject,
    getProxy: () => getSettings().getGroup("auth"),
    appUrl: loadEnv().APP_URL,
    guard: async () =>
      new MediaUploadGuard(
        getCounterStore(),
        await getSettings().getGroup("media"),
        "content-package",
      ),
    audit: getAudit(),
    service: new ContentPackageService({
      db: getDb(),
      audit: getAudit(),
      pages: getPageService(),
      works: getPortfolioService(),
      menus: getMenuService(),
      media: getMediaService(),
      imageLimits,
      themeContent: async () => (await getSettings().getGroup("themeContent")).values,
      saveThemeContent: async (value, subject) => {
        await getAdminWrites().updateSetting(
          { key: "themeContent.values", value },
          { id: subject.userId, label: subject.email },
        );
      },
      portfolioEnabled,
    }),
  };
}
