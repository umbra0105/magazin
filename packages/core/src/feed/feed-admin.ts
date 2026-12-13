import { DomainError, ValidationError } from "@ecom/shared";
import type { AuditService } from "../audit/audit-service";
import { inTx, type Db } from "../db-tx";
import { assertCan, type PermissionSubject } from "../rbac/can";
import { getSettingSchema, type SettingKey } from "../settings/registry";
import {
  FEED_BARCODE_WARNING_CODES,
  FEED_EXCLUSION_REASONS,
  type FeedBarcodeWarningCode,
  type FeedExclusion,
  type FeedExclusionReason,
  type FeedWarning,
} from "./feed-reader";
import { googleCategorySchema } from "./feed-schemas";
import type { FeedService, FeedSnapshot } from "./feed-service";

/**
 * Administrarea feed-ului Google Merchant (Faza 17d). Citirea (starea, raportul de excluse, previzualizarea, lista
 * corespondențelor) cere `marketing.read`; orice scriere (corespondențe, setări, regenerare) cere `marketing.manage`,
 * verificate AICI. Fiecare scriere intră în jurnalul de audit. Raportul NU conține date despre clienți, cost sau stoc.
 */
export class FeedAdminError extends DomainError {
  constructor(code: "FEED_CATEGORY_NOT_FOUND", message: string) {
    super(code, message);
  }
}

export const FEED_EXCLUDED_PAGE_SIZE = 50;
/** Câte rânduri are previzualizarea în text. */
export const FEED_PREVIEW_ROWS = 50;

export interface FeedAdminSettings {
  maxPriceMinor: number;
  cacheMinutes: number;
  includeDigital: boolean;
}

export interface FeedAdminDeps {
  db: Db;
  audit: AuditService;
  feed: Pick<FeedService, "getFeed" | "refresh">;
  now?: () => Date;
  /** Setările curente ale feed-ului (pentru a scrie doar ce s-a schimbat). */
  readSettings: () => Promise<FeedAdminSettings>;
  /** Scrie o setare (cu jurnalul ei); validarea valorii o face serviciul, înainte de apel. */
  updateSetting: (key: SettingKey, value: unknown, subject: PermissionSubject) => Promise<void>;
}

export interface FeedOverview {
  generatedAt: Date;
  includedCount: number;
  excludedCount: number;
  /** Produse (rânduri) peste plafonul de plauzibilitate: alertă. */
  overCapCount: number;
  /** Produse care rămân în feed, dar nu au categorie Google. */
  warningCount: number;
  /** Produse cu variante trimise fără cod de bare (EAN necompletat). */
  noGtinCount: number;
  /** Produse cu un EAN invalid, care nu s-a trimis. */
  invalidGtinCount: number;
  /** Rândurile din lista de avertizări de cod de bare. */
  barcodeWarningCount: number;
  byReason: Partial<Record<FeedExclusionReason, number>>;
  maxPriceMinor: number;
  cacheMinutes: number;
  includeDigital: boolean;
  currency: string;
}

export interface FeedExcludedList {
  items: FeedExclusion[];
  total: number;
  page: number;
  pageCount: number;
  /** Motivul filtrului aplicat (`null` = toate). */
  reason: FeedExclusionReason | null;
}

export interface FeedWarningList {
  items: FeedWarning[];
  total: number;
  page: number;
  pageCount: number;
  /** Tipul filtrat (`null` = amândouă). */
  code: FeedBarcodeWarningCode | null;
}

export interface CategoryMappingRow {
  id: string;
  path: string;
  name: string;
  depth: number;
  /** Corespondența proprie. */
  own: string | null;
  /** Ce moștenește de la cel mai apropiat strămoș (doar când nu are una proprie). */
  inherited: string | null;
}

export type SaveFeedSettingsResult = { ok: true } | { ok: false; errors: Record<string, string> };

const SETTING_FIELDS = ["maxPriceMinor", "cacheMinutes", "includeDigital"] as const;

const isReason = (value: unknown): value is FeedExclusionReason =>
  typeof value === "string" && (FEED_EXCLUSION_REASONS as readonly string[]).includes(value);

const isBarcodeCode = (value: unknown): value is FeedBarcodeWarningCode =>
  typeof value === "string" && (FEED_BARCODE_WARNING_CODES as readonly string[]).includes(value);

const barcodeWarnings = (snapshot: FeedSnapshot): FeedWarning[] =>
  snapshot.build.warnings.filter((row) => isBarcodeCode(row.code));

/** Pagina cerută dintr-o listă deja în memorie; o pagină în afara listei cade pe prima sau pe ultima. */
function pageOf<T>(rows: readonly T[], requested: number | undefined) {
  const pageCount = Math.max(1, Math.ceil(rows.length / FEED_EXCLUDED_PAGE_SIZE));
  const wanted = Number.isInteger(requested) && (requested ?? 0) >= 1 ? requested! : 1;
  const page = Math.min(wanted, pageCount);
  return {
    items: rows.slice((page - 1) * FEED_EXCLUDED_PAGE_SIZE, page * FEED_EXCLUDED_PAGE_SIZE),
    total: rows.length,
    page,
    pageCount,
  };
}

export class FeedAdminService {
  constructor(private readonly deps: FeedAdminDeps) {}

  // ---------------------------------------------------------------- citire

  async overview(subject: PermissionSubject | null): Promise<FeedOverview> {
    assertCan(subject, "marketing.read");
    const [snapshot, settings] = await Promise.all([
      this.deps.feed.getFeed(),
      this.deps.readSettings(),
    ]);
    return this.overviewOf(snapshot, settings.cacheMinutes);
  }

  private overviewOf(snapshot: FeedSnapshot, cacheMinutes: number): FeedOverview {
    const byReason: Partial<Record<FeedExclusionReason, number>> = {};
    for (const row of snapshot.build.excluded) {
      byReason[row.reason] = (byReason[row.reason] ?? 0) + 1;
    }
    const barcode = barcodeWarnings(snapshot);
    const productsWith = (code: FeedBarcodeWarningCode): number =>
      new Set(barcode.filter((row) => row.code === code).map((row) => row.productId)).size;
    return {
      generatedAt: snapshot.generatedAt,
      includedCount: snapshot.includedCount,
      excludedCount: snapshot.excludedCount,
      overCapCount: byReason.over_cap ?? 0,
      warningCount: snapshot.build.warnings.filter((row) => row.code === "no_google_category")
        .length,
      noGtinCount: productsWith("no_gtin"),
      invalidGtinCount: productsWith("invalid_gtin"),
      barcodeWarningCount: barcode.length,
      byReason,
      maxPriceMinor: snapshot.config.maxPriceMinor,
      cacheMinutes,
      includeDigital: snapshot.config.includeDigital,
      currency: snapshot.config.currency,
    };
  }

  async listExcluded(
    subject: PermissionSubject | null,
    filters: { reason?: string | undefined; page?: number | undefined },
  ): Promise<FeedExcludedList> {
    assertCan(subject, "marketing.read");
    const snapshot = await this.deps.feed.getFeed();
    const reason = isReason(filters.reason) ? filters.reason : null;
    const rows = snapshot.build.excluded.filter((row) => reason === null || row.reason === reason);
    return { ...pageOf(rows, filters.page), reason };
  }

  /** Variantele din feed trimise fără cod de bare (EAN lipsă sau invalid), cu produsul lor. */
  async listWarnings(
    subject: PermissionSubject | null,
    filters: { code?: string | undefined; page?: number | undefined },
  ): Promise<FeedWarningList> {
    assertCan(subject, "marketing.read");
    const snapshot = await this.deps.feed.getFeed();
    const code = isBarcodeCode(filters.code) ? filters.code : null;
    const rows = barcodeWarnings(snapshot).filter((row) => code === null || row.code === code);
    return { ...pageOf(rows, filters.page), code };
  }

  /** Primele rânduri ale feed-ului, ca text simplu (SKU, titlu, preț, disponibilitate), fără XML. */
  async preview(subject: PermissionSubject | null): Promise<string[]> {
    assertCan(subject, "marketing.read");
    const snapshot = await this.deps.feed.getFeed();
    return snapshot.build.items
      .slice(0, FEED_PREVIEW_ROWS)
      .map(
        (item) =>
          `${item.id} · ${item.title} · ${item.salePrice ?? item.price}${
            item.salePrice === null ? "" : ` (preț întreg ${item.price})`
          } · ${item.availability}`,
      );
  }

  async listCategoryMappings(subject: PermissionSubject | null): Promise<CategoryMappingRow[]> {
    assertCan(subject, "marketing.read");
    const [categories, mappings] = await Promise.all([
      this.deps.db.category.findMany({
        orderBy: { path: "asc" },
        select: { id: true, path: true, name: true, depth: true },
      }),
      this.deps.db.feedCategoryMapping.findMany({
        select: { categoryId: true, googleCategory: true },
      }),
    ]);
    const ownById = new Map(mappings.map((m) => [m.categoryId, m.googleCategory]));
    const idByPath = new Map(categories.map((c) => [c.path, c.id]));
    return categories.map((category) => {
      const own = ownById.get(category.id) ?? null;
      let inherited: string | null = null;
      if (own === null) {
        const segments = category.path.split("/");
        for (let i = segments.length - 1; i >= 1 && inherited === null; i -= 1) {
          const id = idByPath.get(segments.slice(0, i).join("/"));
          inherited = id === undefined ? null : (ownById.get(id) ?? null);
        }
      }
      return { ...category, own, inherited };
    });
  }

  // ---------------------------------------------------------------- scriere

  /** Pune sau înlocuiește corespondența unei categorii; `null` o șterge. */
  async saveCategoryMapping(
    subject: PermissionSubject | null,
    input: { categoryId: string; googleCategory: string | null },
  ): Promise<void> {
    assertCan(subject, "marketing.manage");
    let value: string | null = null;
    if (input.googleCategory !== null) {
      const parsed = googleCategorySchema.safeParse(input.googleCategory);
      if (!parsed.success) {
        throw new ValidationError(parsed.error.issues[0]?.message ?? "Categorie Google invalidă");
      }
      value = parsed.data;
    }
    const before = await inTx(this.deps.db, async (tx) => {
      const category = await tx.category.findUnique({
        where: { id: input.categoryId },
        select: { id: true },
      });
      if (!category) {
        throw new FeedAdminError("FEED_CATEGORY_NOT_FOUND", "Categoria nu există.");
      }
      const existing = await tx.feedCategoryMapping.findUnique({
        where: { categoryId: input.categoryId },
        select: { googleCategory: true },
      });
      if (value === null) {
        await tx.feedCategoryMapping.deleteMany({ where: { categoryId: input.categoryId } });
      } else {
        await tx.feedCategoryMapping.upsert({
          where: { categoryId: input.categoryId },
          create: { categoryId: input.categoryId, googleCategory: value },
          update: { googleCategory: value },
        });
      }
      return existing?.googleCategory ?? null;
    });
    if (before === value) return;
    await this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action: value === null ? "feed.mapping.clear" : "feed.mapping.save",
      entity: "feed_category_mapping",
      entityId: input.categoryId,
      before: { googleCategory: before },
      after: { googleCategory: value },
    });
  }

  /** Setările feed-ului: fiecare valoare se validează cu schema ei din registru; se scrie doar ce s-a schimbat. */
  async saveSettings(
    subject: PermissionSubject | null,
    input: Partial<FeedAdminSettings>,
  ): Promise<SaveFeedSettingsResult> {
    assertCan(subject, "marketing.manage");
    const errors: Record<string, string> = {};
    const next: [SettingKey, unknown][] = [];
    for (const [name, value] of Object.entries(input)) {
      const key = `feed.${name}`;
      const schema = (SETTING_FIELDS as readonly string[]).includes(name)
        ? getSettingSchema(key)
        : undefined;
      if (!schema || !schema.safeParse(value).success) errors[key] = "invalid";
      else next.push([key as SettingKey, schema.parse(value)]);
    }
    if (Object.keys(errors).length > 0) return { ok: false, errors };
    const current = await this.deps.readSettings();
    for (const [key, value] of next) {
      const field = key.slice("feed.".length) as keyof FeedAdminSettings;
      if (JSON.stringify(current[field]) === JSON.stringify(value)) continue;
      await this.deps.updateSetting(key, value, subject);
    }
    return { ok: true };
  }

  /** Reconstruiește feed-ul acum (ocolește cache-ul). Auditat, fără date. */
  async refresh(subject: PermissionSubject | null): Promise<FeedSnapshot> {
    assertCan(subject, "marketing.manage");
    const snapshot = await this.deps.feed.refresh();
    await this.deps.audit.record({
      actorId: subject.userId,
      actorLabel: subject.email,
      action: "feed.refresh",
      entity: "feed",
      entityId: "google",
      after: { included: snapshot.includedCount, excluded: snapshot.excludedCount },
    });
    return snapshot;
  }
}
