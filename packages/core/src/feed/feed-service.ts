import type { SettingsService } from "../settings/settings-service";
import type { FeedBuild, FeedConfig, FeedReader } from "./feed-reader";
import { renderGoogleFeed } from "./feed-render";

/**
 * Serviciul feed-ului (Faza 17d): citește setările, construiește feed-ul prin `FeedReader` și îl ține în cache `feed.cacheMinutes`
 * minute (ceas injectat în teste). O setare schimbată (plafon, moneda, produse digitale, afișarea reducerilor) schimbă cheia
 * cache-ului, deci se aplică imediat; prețurile noi apar cel târziu la expirarea duratei. O singură construire simultană.
 * Funcționează și cu flag-ul `merchantFeed` oprit (raportul din admin îl folosește); ruta publică e cea care răspunde 404.
 */
export interface FeedSnapshot {
  xml: string;
  build: FeedBuild;
  generatedAt: Date;
  includedCount: number;
  /** Rânduri excluse (un produs întreg sau o variantă). */
  excludedCount: number;
  config: FeedConfig;
}

export interface FeedServiceDeps {
  reader: Pick<FeedReader, "build">;
  settings: Pick<SettingsService, "getGroup">;
  /** `APP_URL`; «/» de la sfârșit se scoate. */
  baseUrl: string;
  now?: () => Date;
}

interface CacheEntry {
  key: string;
  expiresAt: number;
  snapshot: FeedSnapshot;
}

export class FeedService {
  private readonly reader: Pick<FeedReader, "build">;
  private readonly settings: Pick<SettingsService, "getGroup">;
  private readonly baseUrl: string;
  private readonly now: () => Date;
  private cache: CacheEntry | null = null;
  private inFlight: { key: string; promise: Promise<FeedSnapshot> } | null = null;

  constructor(deps: FeedServiceDeps) {
    this.reader = deps.reader;
    this.settings = deps.settings;
    this.baseUrl = deps.baseUrl.replace(/\/+$/, "");
    this.now = deps.now ?? (() => new Date());
  }

  private async readConfig(): Promise<{
    config: FeedConfig;
    ttlMs: number;
    storeName: string;
    tagline: string;
  }> {
    const [general, regional, catalog, inventory, feed] = await Promise.all([
      this.settings.getGroup("general"),
      this.settings.getGroup("regional"),
      this.settings.getGroup("catalog"),
      this.settings.getGroup("inventory"),
      this.settings.getGroup("feed"),
    ]);
    return {
      config: {
        baseUrl: this.baseUrl,
        currency: regional.currency,
        showSalePricing: catalog.showSalePricing,
        lowStockSteps: inventory.lowStockSteps,
        defaultLeadTimeDays: inventory.defaultLeadTimeDays,
        maxPriceMinor: feed.maxPriceMinor,
        includeDigital: feed.includeDigital,
      },
      ttlMs: feed.cacheMinutes * 60_000,
      storeName: general.storeName,
      tagline: general.storeTagline,
    };
  }

  /** Feed-ul curent: din cache cât e valabil, altfel reconstruit. */
  async getFeed(): Promise<FeedSnapshot> {
    return this.load(false);
  }

  /** Reconstruiește acum, ocolind cache-ul. */
  async refresh(): Promise<FeedSnapshot> {
    return this.load(true);
  }

  private async load(force: boolean): Promise<FeedSnapshot> {
    const { config, ttlMs, storeName, tagline } = await this.readConfig();
    const key = JSON.stringify([config, storeName, tagline]);
    const at = this.now().getTime();
    if (!force && this.cache && this.cache.key === key && this.cache.expiresAt > at) {
      return this.cache.snapshot;
    }
    if (!force && this.inFlight?.key === key) return this.inFlight.promise;
    const promise = this.construct(config, storeName, tagline)
      .then((snapshot) => {
        this.cache = { key, expiresAt: snapshot.generatedAt.getTime() + ttlMs, snapshot };
        return snapshot;
      })
      .finally(() => {
        if (this.inFlight?.promise === promise) this.inFlight = null;
      });
    this.inFlight = { key, promise };
    return promise;
  }

  private async construct(
    config: FeedConfig,
    storeName: string,
    tagline: string,
  ): Promise<FeedSnapshot> {
    const build = await this.reader.build(config);
    const xml = renderGoogleFeed(
      { title: storeName, link: this.baseUrl, description: tagline === "" ? storeName : tagline },
      build.items,
    );
    return {
      xml,
      build,
      generatedAt: build.generatedAt,
      includedCount: build.items.length,
      excludedCount: build.excluded.length,
      config,
    };
  }
}
