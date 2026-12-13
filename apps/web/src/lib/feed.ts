import { loadEnv } from "@ecom/config";
import { FeedReader, FeedService } from "@ecom/core";
import { getDb } from "@ecom/db";
import { getStorage } from "./media";
import { getFeatureFlags, getSettings } from "./services";
import { productHref } from "./storefront-urls";

/**
 * Feed-ul Google Merchant (Faza 17d): un singur serviciu pe proces (cache-ul lui e în memorie). Prețul vine din aceeași funcție
 * publică ca pagina produsului (vezi `FeedReader`); aici se leagă doar baza de date, stocarea imaginilor, setările și adresa.
 */
const globalForFeed = globalThis as unknown as { __ecomFeedService?: FeedService };

export function getFeedService(): FeedService {
  globalForFeed.__ecomFeedService ??= new FeedService({
    reader: new FeedReader({ db: getDb(), storage: getStorage(), productPath: productHref }),
    settings: getSettings(),
    baseUrl: loadEnv().APP_URL,
  });
  return globalForFeed.__ecomFeedService;
}

export const merchantFeedEnabled = (): Promise<boolean> =>
  getFeatureFlags().isEnabled("merchantFeed");
