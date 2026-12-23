import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@ecom/db";
import { IntegrationError, formatQuantity, quantityFromTicks } from "@ecom/shared";
import type { OblioProduct } from "@ecom/integrations";
import type { AuditService } from "../audit/audit-service";
import { planOblioStock, type ManagementRef, type OblioStockCounters } from "./oblio-stock-plan";
import {
  OBLIO_MISSING_LIMIT,
  readOblioStockState,
  writeOblioStockState,
  type OblioStockSuccess,
} from "./oblio-stock-state";
import { StockError } from "./stock-errors";
import { loadSyncVariants } from "./stock-sync-variants";
import { StockService, runStockTransaction } from "./stock-service";

/**
 * Citirea stocului din Oblio și aplicarea ei peste mecanismul de «poză» (D1): ora pozei = ÎNCEPUTUL citirii, iar aplicarea e
 * toată-sau-deloc, într-o singură tranzacție. O citire eșuată sau incompletă nu schimbă niciun stoc. Două rulări simultane nu se
 * pot strica: un lacăt comun oprește a doua, iar o poză mai veche decât una aplicată e refuzată întreagă.
 */
type Db = PrismaClient | Prisma.TransactionClient;

export interface OblioStockRead {
  products: OblioProduct[];
  /** Gestiunile care există acum în cont; cele alese trebuie să fie printre ele. */
  available: ManagementRef[];
}

export interface OblioStockSource {
  /** Stoc inventat, doar în dezvoltare: marcat în interfață și în poză. */
  simulated: boolean;
  /** Gestiunile de citit și cea de descărcare, când sursa le impune (DEMO). */
  managements?: ManagementRef[];
  read(): Promise<OblioStockRead>;
}

export interface OblioStockSyncSettings {
  managements: ManagementRef[];
  discharge: ManagementRef | null;
  safetyWindowMinutes: number;
}

/** Lacăt comun aplicației și lucrătorului; `null` = altă citire e în curs. */
export interface SyncLock {
  acquire(): Promise<(() => Promise<void>) | null>;
}

export interface OblioStockSyncDeps {
  db: Db;
  audit: AuditService;
  settings: () => Promise<OblioStockSyncSettings>;
  /** `null` = Oblio nu e configurat: nu se citește nimic. */
  source: () => Promise<OblioStockSource | null>;
  lock?: SyncLock;
  warehouseId?: string;
  now?: () => Date;
}

export interface SyncActor {
  userId: string;
  email: string;
}

export type OblioSyncResult =
  | { status: "applied"; snapshotId: string; counters: OblioStockCounters; mirrored: number }
  | { status: "not_configured" | "busy" }
  | { status: "failed"; message: string };

const TRANSACTION_TIMEOUT_MS = 300_000;
const APPLY_LOCK = "oblio-stock-sync";

const managementKey = (ref: ManagementRef): string =>
  `${ref.workStation.trim().toLowerCase()}\u0000${ref.management.trim().toLowerCase()}`;

const failureText = (error: unknown): string =>
  error instanceof IntegrationError || error instanceof StockError
    ? error.message
    : "Citirea stocului a eșuat";

export class OblioStockSync {
  constructor(private readonly deps: OblioStockSyncDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /** `actor` = `null` pentru rularea automată. */
  async run(actor: SyncActor | null): Promise<OblioSyncResult> {
    const source = await this.deps.source();
    if (!source) return { status: "not_configured" };
    const settings = await this.deps.settings();
    const managements = source.managements ?? settings.managements;
    if (managements.length === 0) return { status: "not_configured" };
    const discharge = source.managements ? (source.managements[0] ?? null) : settings.discharge;

    const release = this.deps.lock ? await this.deps.lock.acquire() : async () => undefined;
    if (!release) return { status: "busy" };
    try {
      return await this.locked(actor, source, managements, discharge, settings);
    } finally {
      await release();
    }
  }

  private async locked(
    actor: SyncActor | null,
    source: OblioStockSource,
    managements: ManagementRef[],
    discharge: ManagementRef | null,
    settings: OblioStockSyncSettings,
  ): Promise<OblioSyncResult> {
    // ora pozei: înainte de prima cerere, ca tot ce se facturează în timpul citirii să rămână «angajat»
    const takenAt = this.now();
    const previous = await readOblioStockState(this.deps.db);
    try {
      const read = await source.read();
      const known = new Set(read.available.map(managementKey));
      const gone = managements.filter((ref) => !known.has(managementKey(ref)));
      if (gone.length > 0) {
        throw new IntegrationError(
          "INVOICE_REJECTED",
          `Gestiunea «${gone.map((ref) => ref.management).join("», «")}» nu există în contul Oblio: alege din nou gestiunile`,
        );
      }
      const warehouse = await this.deps.db.warehouse.findFirst({
        where: this.deps.warehouseId ? { id: this.deps.warehouseId } : { isDefault: true },
        select: { id: true },
      });
      if (!warehouse) {
        throw new StockError("STOCK_NO_WAREHOUSE", "Nu există un depozit implicit pentru stoc.");
      }
      const variants = await loadSyncVariants(this.deps.db, warehouse.id);
      const plan = planOblioStock({ products: read.products, managements, discharge, variants });

      const items = await this.deps.db.inventoryItem.findMany({
        where: {
          warehouseId: warehouse.id,
          variantId: { in: plan.missing.map((entry) => entry.variantId) },
        },
        select: { variantId: true, physical: true, physicalAsOf: true },
      });
      const itemOf = new Map(items.map((item) => [item.variantId, item]));

      const outcome = await runStockTransaction(
        this.deps.db,
        async (tx) => {
          await tx.$executeRaw(
            Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${APPLY_LOCK}, 0))`,
          );
          const snapshot = await tx.stockSnapshot.create({
            data: {
              warehouseId: warehouse.id,
              takenAt,
              source: "api",
              fileName: null,
              fileHash: createHash("sha256")
                .update(JSON.stringify(plan.lines.map((l) => [l.sku, l.quantity.toString()])))
                .digest("hex"),
              rowCount: read.products.length,
              actorId: actor?.userId ?? null,
              actorLabel: actor?.email ?? (source.simulated ? "automat (DEMO)" : "automat"),
              report: {
                source: "oblio",
                simulated: source.simulated,
                counters: { ...plan.counters },
                zeroedMissing: 0,
              },
            },
            select: { id: true },
          });
          const stock = new StockService({ db: tx, now: () => this.now() });
          let mirrored = 0;
          // liniile sunt în ordinea identificatorului de variantă, aceeași în care se blochează rândurile
          for (const line of plan.lines) {
            const result = await stock.applySnapshot({
              variantId: line.variantId,
              warehouseId: warehouse.id,
              snapshotId: snapshot.id,
              quantity: line.quantity,
              takenAt,
              safetyWindowMinutes: settings.safetyWindowMinutes,
            });
            if (!result.applied) {
              throw new StockError(
                "STOCK_SYNC_NOT_NEWER",
                "Există deja o citire mai nouă: aceasta nu s-a aplicat.",
              );
            }
            mirrored += result.mirroredIds.length;
          }
          return { snapshotId: snapshot.id, mirrored };
        },
        { timeout: TRANSACTION_TIMEOUT_MS },
      );

      const success: OblioStockSuccess = {
        takenAt: takenAt.toISOString(),
        simulated: source.simulated,
        counters: plan.counters,
        missing: plan.missing.slice(0, OBLIO_MISSING_LIMIT).map((entry) => {
          const item = itemOf.get(entry.variantId);
          return {
            ...entry,
            hadStock: (item?.physicalAsOf ?? null) !== null,
            current: item ? formatQuantity(quantityFromTicks(item.physical)) : null,
          };
        }),
        discharge,
        dischargeable: plan.dischargeable,
      };
      await writeOblioStockState(this.deps.db, {
        attemptAt: takenAt.toISOString(),
        error: null,
        success,
      });
      if (actor || plan.counters.changed > 0 || outcome.mirrored > 0) {
        await this.deps.audit.record({
          actorId: actor?.userId ?? null,
          actorLabel: actor?.email ?? "sistem",
          action: "stock.sync.apply",
          entity: "stock_snapshot",
          entityId: outcome.snapshotId,
          after: {
            simulated: source.simulated,
            takenAt: success.takenAt,
            managements: managements.map((ref) => ref.management),
            counters: { ...plan.counters },
            mirrored: outcome.mirrored,
          },
        });
      }
      return {
        status: "applied",
        snapshotId: outcome.snapshotId,
        counters: plan.counters,
        mirrored: outcome.mirrored,
      };
    } catch (error) {
      const message = failureText(error);
      await writeOblioStockState(this.deps.db, {
        attemptAt: takenAt.toISOString(),
        error: message,
        success: previous?.success ?? null,
      });
      // în jurnal: cererile cuiva și prima cădere după o citire reușită (nu fiecare reîncercare automată)
      if (actor || !previous?.error) {
        await this.deps.audit.record({
          actorId: actor?.userId ?? null,
          actorLabel: actor?.email ?? "sistem",
          action: "stock.sync.apply",
          entity: "stock_snapshot",
          after: { error: message },
          outcome: "failed",
        });
      }
      return { status: "failed", message };
    }
  }
}
