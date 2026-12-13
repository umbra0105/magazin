import type { Prisma, PrismaClient } from "@ecom/db";
import type { StorageDriver } from "@ecom/integrations";
import { QUANTITY_FACTOR } from "@ecom/shared";
import { buildStockOverviewRow } from "../inventory/stock-overview";
import {
  createPrismaStockOverviewStore,
  type StockOverviewStore,
} from "../inventory/stock-overview-store";
import { pickBestVariantImage } from "../media/urls";
import { displayedPrice } from "../storefront/listing-price";
import {
  publicAvailabilityOfRow,
  type PublicAvailability,
} from "../storefront/public-availability";
import { feedDescription, feedPrice, feedTitle, isValidGtin, salePriceWindow } from "./feed-format";
import { FEED_ADDITIONAL_IMAGES_MAX, type FeedAvailability, type FeedItem } from "./feed-render";

type Db = PrismaClient | Prisma.TransactionClient;

/**
 * Citirea feed-ului Google Merchant (Faza 17d). ⚠️ Prețul NU se calculează aici: vine din ACEEAȘI funcție publică pe care o
 * folosește pagina produsului (`displayedPrice`, cu aceeași setare de afișare a reducerilor și același ceas), deci prețul din feed
 * e prețul de pe pagină; niciun grup de clienți, niciun preț de partener. Disponibilitatea vine din aceeași regulă publică
 * (`buildStockOverviewRow` + `publicAvailabilityOfRow`). Câmpurile de achiziție nu sunt selectate nicăieri, iar cantitățile
 * de stoc nu ies (doar starea vizibilă). Citirea e în loturi (fără N+1). Produsele cu motive de excludere NU se «repară»
 * (nici preț estimat, nici imagine de înlocuire): ies din feed și apar în raport.
 */

export interface FeedConfig {
  /** Adresa magazinului, fără «/» la sfârșit (din `APP_URL`). */
  baseUrl: string;
  /** Moneda din setări (`regional.currency`). */
  currency: string;
  /** Aceeași setare ca vitrina (`catalog.showSalePricing`): cu ea oprită nu iese nicio promoție. */
  showSalePricing: boolean;
  lowStockSteps: number;
  defaultLeadTimeDays: number;
  /** Plafonul de plauzibilitate (`feed.maxPriceMinor`), în bani cu TVA inclus. */
  maxPriceMinor: number;
  /** `feed.includeDigital`. */
  includeDigital: boolean;
}

export const FEED_EXCLUSION_REASONS = [
  "draft",
  "archived",
  "deleted",
  "scheduled",
  "voucher",
  "digital",
  "no_price",
  "over_cap",
  "price_per_measure",
  "no_image",
] as const;
export type FeedExclusionReason = (typeof FEED_EXCLUSION_REASONS)[number];

export interface FeedExclusion {
  productId: string;
  productSlug: string;
  productTitle: string;
  /** `null` când se exclude tot produsul. */
  variantId: string | null;
  sku: string | null;
  reason: FeedExclusionReason;
  /** Prețul public care a depășit plafonul sau care nu e valid, în bani (doar pentru raportul din admin). */
  priceMinor: number | null;
}

/** Variante care sunt în feed, dar fără cod de bare: EAN lipsă sau cu cifra de control greșită (nu se trimite). */
export const FEED_BARCODE_WARNING_CODES = ["no_gtin", "invalid_gtin"] as const;
export type FeedBarcodeWarningCode = (typeof FEED_BARCODE_WARNING_CODES)[number];

export interface FeedWarning {
  productId: string;
  productSlug: string;
  productTitle: string;
  /** `null` când avertizarea privește tot produsul. */
  variantId: string | null;
  sku: string | null;
  code: "no_google_category" | FeedBarcodeWarningCode;
}

export interface FeedBuild {
  items: FeedItem[];
  excluded: FeedExclusion[];
  warnings: FeedWarning[];
  generatedAt: Date;
}

export interface FeedReaderDeps {
  db: Db;
  storage: StorageDriver;
  now?: () => Date;
  stockStore?: StockOverviewStore;
  /** Adresa produsului fără domeniu (aceeași ca în vitrină: `productHref`). */
  productPath: (slug: string) => string;
}

const BATCH = 200;

const productSelect = {
  id: true,
  slug: true,
  title: true,
  description: true,
  type: true,
  isGiftVoucher: true,
  priceBasis: true,
  publishedAt: true,
  brand: { select: { name: true } },
  categories: {
    where: { isPrimary: true },
    take: 1,
    select: { category: { select: { path: true } } },
  },
  options: {
    orderBy: { position: "asc" },
    select: {
      id: true,
      values: { select: { id: true, value: true } },
    },
  },
  variants: {
    orderBy: [{ position: "asc" }, { id: "asc" }],
    select: {
      id: true,
      sku: true,
      ean: true,
      price: true,
      salePrice: true,
      saleStartsAt: true,
      saleEndsAt: true,
      weightGrams: true,
      priceBasis: true,
      manufacturerPartNumber: true,
      optionValues: { select: { optionId: true, optionValueId: true } },
    },
  },
  media: {
    orderBy: [{ position: "asc" }, { id: "asc" }],
    select: {
      variantId: true,
      media: {
        select: {
          status: true,
          alt: true,
          storageKey: true,
          width: true,
          height: true,
          blurhash: true,
          variants: true,
        },
      },
    },
  },
} satisfies Prisma.ProductSelect;

type ProductRow = Prisma.ProductGetPayload<{ select: typeof productSelect }>;

const DAY_MS = 86_400_000;

/** Prima zi (00:00 UTC) la `days` zile după ziua lui `now`, ca ISO 8601. */
function dateAfterDays(now: Date, days: number): string {
  const startOfDay = now.getTime() - (now.getTime() % DAY_MS);
  return `${new Date(startOfDay + days * DAY_MS).toISOString().slice(0, 19)}Z`;
}

function feedAvailability(a: PublicAvailability): FeedAvailability {
  if (a.state === "unavailable") return "out_of_stock";
  return a.state === "on_order" ? "backorder" : "in_stock";
}

export class FeedReader {
  private readonly db: Db;
  private readonly storage: StorageDriver;
  private readonly now: () => Date;
  private readonly stock: StockOverviewStore;
  private readonly productPath: (slug: string) => string;

  constructor(deps: FeedReaderDeps) {
    this.db = deps.db;
    this.storage = deps.storage;
    this.now = deps.now ?? (() => new Date());
    this.stock = deps.stockStore ?? createPrismaStockOverviewStore(deps.db);
    this.productPath = deps.productPath;
  }

  async build(config: FeedConfig): Promise<FeedBuild> {
    const at = this.now();
    const items: FeedItem[] = [];
    const excluded: FeedExclusion[] = [];
    const warnings: FeedWarning[] = [];

    const categories = await this.categoryLookup();
    const warehouse = await this.stock.defaultWarehouse();

    // produsele care NU sunt active sau sunt în coșul de gunoi: doar pentru raport (titlu, motiv)
    const inactive = await this.db.product.findMany({
      where: { OR: [{ status: { not: "active" } }, { deletedAt: { not: null } }] },
      orderBy: { id: "asc" },
      take: 10_000,
      select: { id: true, slug: true, title: true, status: true, deletedAt: true },
    });
    for (const row of inactive) {
      excluded.push({
        productId: row.id,
        productSlug: row.slug,
        productTitle: row.title,
        variantId: null,
        sku: null,
        reason: row.deletedAt !== null ? "deleted" : row.status === "draft" ? "draft" : "archived",
        priceMinor: null,
      });
    }

    let cursor: string | undefined;
    for (;;) {
      const rows = await this.db.product.findMany({
        where: { status: "active", deletedAt: null, ...(cursor && { id: { gt: cursor } }) },
        orderBy: { id: "asc" },
        take: BATCH,
        select: productSelect,
      });
      if (rows.length === 0) break;
      cursor = (rows.at(-1) as ProductRow).id;
      const sources = warehouse
        ? await this.stock.loadSources({
            warehouseId: warehouse.id,
            productIds: rows.map((r) => r.id),
            limit: 100_000,
          })
        : [];
      const sourceByVariant = new Map(sources.map((s) => [s.variantId, s]));
      for (const row of rows) {
        this.evaluate(row, { config, at, sourceByVariant, categories, items, excluded, warnings });
      }
      if (rows.length < BATCH) break;
    }

    return { items, excluded, warnings, generatedAt: at };
  }

  private evaluate(
    row: ProductRow,
    ctx: {
      config: FeedConfig;
      at: Date;
      sourceByVariant: Map<string, Awaited<ReturnType<StockOverviewStore["loadSources"]>>[number]>;
      categories: CategoryLookup;
      items: FeedItem[];
      excluded: FeedExclusion[];
      warnings: FeedWarning[];
    },
  ): void {
    const { config, at, sourceByVariant, categories, items, excluded, warnings } = ctx;
    const base = { productId: row.id, productSlug: row.slug, productTitle: row.title };
    const dropProduct = (reason: FeedExclusionReason): void => {
      excluded.push({ ...base, variantId: null, sku: null, reason, priceMinor: null });
    };

    if (row.publishedAt !== null && row.publishedAt.getTime() > at.getTime()) {
      return dropProduct("scheduled");
    }
    if (row.isGiftVoucher) return dropProduct("voucher");
    if (row.type === "digital" && !config.includeDigital) return dropProduct("digital");

    const path = row.categories[0]?.category.path ?? null;
    const googleCategory = path === null ? null : categories.googleCategory(path);
    const productType = path === null ? null : categories.productType(path);
    const itemsBefore = items.length;

    const optionValueText = new Map(
      row.options.flatMap((o) => o.values.map((v) => [v.id, v.value] as const)),
    );
    const sharedImages = this.imagesOf(row, null);
    const multi = row.variants.length > 1;

    if (row.variants.length === 0) {
      excluded.push({ ...base, variantId: null, sku: null, reason: "no_price", priceMinor: null });
      return;
    }

    for (const variant of row.variants) {
      const dropVariant = (reason: FeedExclusionReason, priceMinor: number | null = null): void => {
        excluded.push({ ...base, variantId: variant.id, sku: variant.sku, reason, priceMinor });
      };
      // ⚠️ aceeași funcție, aceeași setare și același ceas ca pagina produsului
      const shown = displayedPrice(variant, at, config.showSalePricing);
      const highest = Math.max(shown.amount, shown.compareAt ?? 0);
      if (shown.amount <= 0) {
        dropVariant("no_price", shown.amount);
        continue;
      }
      if (highest > config.maxPriceMinor) {
        dropVariant("over_cap", highest);
        continue;
      }

      const source = sourceByVariant.get(variant.id);
      const basis = (variant.priceBasis ?? row.priceBasis) === "step" ? "step" : "unit";
      const stepTicks = source ? BigInt(source.saleStep) : QUANTITY_FACTOR;
      // prețul pe unitate de măsură cu pas de vânzare ≠ o unitate nu e prețul bucății cumpărabile
      if (basis === "unit" && stepTicks !== QUANTITY_FACTOR) {
        dropVariant("price_per_measure", shown.amount);
        continue;
      }

      const images = [...new Set([...this.imagesOf(row, variant.id), ...sharedImages])];
      const [mainImage, ...otherImages] = images;
      if (mainImage === undefined) {
        dropVariant("no_image");
        continue;
      }

      const availability = source
        ? publicAvailabilityOfRow(
            buildStockOverviewRow(source, {
              defaultLowStockSteps: config.lowStockSteps,
              defaultLeadTimeDays: config.defaultLeadTimeDays,
            }),
          )
        : ({
            state: "unavailable",
            purchasable: false,
            leadTimeDays: null,
            remainingSteps: null,
          } satisfies PublicAvailability);
      const label = multi
        ? row.options
            .map((o) => variant.optionValues.find((ov) => ov.optionId === o.id))
            .flatMap((ov) => (ov ? [optionValueText.get(ov.optionValueId) ?? ""] : []))
            .filter((text) => text !== "")
            .join(" · ")
        : "";
      const onSale = shown.compareAt !== null;
      // fără cod de bare valid produsul rămâne în feed, cu «identifier_exists = no» și o avertizare în administrare
      const ean = (variant.ean ?? "").trim();
      const gtin = ean !== "" && isValidGtin(ean) ? ean : null;
      const manufacturerCode = variant.manufacturerPartNumber?.trim() || null;
      if (gtin === null) {
        warnings.push({
          ...base,
          variantId: variant.id,
          sku: variant.sku,
          code: ean === "" ? "no_gtin" : "invalid_gtin",
        });
      }

      items.push({
        id: variant.sku,
        itemGroupId: multi ? row.slug : null,
        title: feedTitle(row.title, label),
        description: feedDescription(row.description, row.title),
        link: `${config.baseUrl}${this.productPath(row.slug)}`,
        imageLink: this.absolute(config.baseUrl, mainImage),
        additionalImageLinks: otherImages
          .slice(0, FEED_ADDITIONAL_IMAGES_MAX)
          .map((url) => this.absolute(config.baseUrl, url)),
        availability: feedAvailability(availability),
        availabilityDate:
          availability.state === "on_order" && availability.leadTimeDays !== null
            ? dateAfterDays(at, availability.leadTimeDays)
            : null,
        // cu promoție activă: «g:price» e prețul tăiat al paginii, «g:sale_price» prețul curent
        price: feedPrice(onSale ? (shown.compareAt as number) : shown.amount, config.currency),
        salePrice: onSale ? feedPrice(shown.amount, config.currency) : null,
        salePriceEffectiveDate: onSale
          ? salePriceWindow(variant.saleStartsAt, variant.saleEndsAt)
          : null,
        brand: row.brand?.name ?? null,
        gtin,
        // SKU-ul ține loc de MPN doar lângă un GTIN; fără GTIN se trimite numai un cod real al producătorului
        mpn: manufacturerCode ?? (gtin === null ? null : variant.sku),
        condition: "new",
        googleProductCategory: googleCategory,
        productType,
        shippingWeight:
          variant.weightGrams !== null && variant.weightGrams > 0
            ? `${variant.weightGrams} g`
            : null,
      });
    }
    // avertizarea privește doar produsele care chiar sunt în feed (unul exclus nu «rămâne» nicăieri)
    if (googleCategory === null && items.length > itemsBefore) {
      warnings.push({ ...base, variantId: null, sku: null, code: "no_google_category" });
    }
  }

  /** Adresele imaginilor gata de folosit ale produsului (`variantId` nul) sau ale unei variante, în ordinea din bibliotecă. */
  private imagesOf(row: ProductRow, variantId: string | null): string[] {
    const urls: string[] = [];
    for (const entry of row.media) {
      if (entry.variantId !== variantId) continue;
      if (entry.media.status !== "ready") continue;
      const picked = pickBestVariantImage(entry.media, this.storage, "large");
      if (picked) urls.push(picked.url);
    }
    return urls;
  }

  private absolute(base: string, url: string): string {
    return url.startsWith("/") ? `${base}${url}` : url;
  }

  private async categoryLookup(): Promise<CategoryLookup> {
    const [categories, mappings] = await Promise.all([
      this.db.category.findMany({ select: { id: true, path: true, name: true } }),
      this.db.feedCategoryMapping.findMany({ select: { categoryId: true, googleCategory: true } }),
    ]);
    return new CategoryLookup(categories, mappings);
  }
}

/** Căile categoriilor și corespondențele cu categoria Google, cu moștenire de la părinte (cel mai apropiat strămoș cu corespondență). */
class CategoryLookup {
  private readonly idByPath = new Map<string, string>();
  private readonly nameByPath = new Map<string, string>();
  private readonly googleById = new Map<string, string>();

  constructor(
    categories: readonly { id: string; path: string; name: string }[],
    mappings: readonly { categoryId: string; googleCategory: string }[],
  ) {
    for (const c of categories) {
      this.idByPath.set(c.path, c.id);
      this.nameByPath.set(c.path, c.name);
    }
    for (const m of mappings) this.googleById.set(m.categoryId, m.googleCategory);
  }

  private ancestors(path: string): string[] {
    const segments = path.split("/");
    return segments.map((_s, i) => segments.slice(0, i + 1).join("/"));
  }

  googleCategory(path: string): string | null {
    for (const p of this.ancestors(path).reverse()) {
      const id = this.idByPath.get(p);
      const value = id === undefined ? undefined : this.googleById.get(id);
      if (value !== undefined) return value;
    }
    return null;
  }

  productType(path: string): string | null {
    const names = this.ancestors(path).flatMap((p) => {
      const name = this.nameByPath.get(p);
      return name === undefined ? [] : [name];
    });
    return names.length === 0 ? null : names.join(" > ");
  }
}
