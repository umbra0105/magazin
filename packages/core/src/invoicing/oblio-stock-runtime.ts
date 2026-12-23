import { createHash, randomUUID } from "node:crypto";
import type { Redis } from "ioredis";
import type { PrismaClient } from "@ecom/db";
import { IntegrationError } from "@ecom/shared";
import { isDemoPaymentAllowed, type DemoGuardEnv } from "@ecom/integrations";
import { AuditService, createPrismaAuditStore } from "../audit";
import type { ManagementRef } from "../inventory/oblio-stock-plan";
import {
  OblioStockSync,
  type OblioStockSource,
  type OblioStockSyncSettings,
  type SyncLock,
} from "../inventory/oblio-stock-sync";
import { loadSyncVariants } from "../inventory/stock-sync-variants";
import { settingGroups } from "../settings/registry";
import type { Db } from "../db-tx";
import type { InvoicingConfigService } from "./invoice-config";

/**
 * Legăturile reale ale citirii de stoc din Oblio: setările, sursa (contul Oblio sau, DOAR în dezvoltare, stoc DEMO inventat) și
 * lacătul comun din Redis.
 */
export const OBLIO_DEMO_STOCK_KEY = "stockState.oblio.demo";
export type OblioDemoStockMode = "off" | "on" | "fail";

export const DEMO_MANAGEMENT: ManagementRef = { workStation: "DEMO", management: "Gestiune DEMO" };

/** Cât poate aștepta citirea de stoc un loc sub limita de apeluri (mai mult decât o emitere). */
const READ_MAX_WAIT_MS = 60_000;

export async function readOblioStockSettings(db: Db): Promise<OblioStockSyncSettings> {
  const rows = await db.setting.findMany({
    where: {
      key: {
        in: [
          "inventory.oblioReadManagements",
          "inventory.oblioDischargeManagement",
          "inventory.snapshotSafetyWindowMinutes",
        ],
      },
    },
  });
  const value = (key: string): unknown => rows.find((row) => row.key === key)?.value;
  const inventory = settingGroups.inventory;
  const managements = inventory.oblioReadManagements.safeParse(
    value("inventory.oblioReadManagements"),
  );
  const discharge = inventory.oblioDischargeManagement.safeParse(
    value("inventory.oblioDischargeManagement"),
  );
  const window = inventory.snapshotSafetyWindowMinutes.safeParse(
    value("inventory.snapshotSafetyWindowMinutes"),
  );
  return {
    managements: managements.success ? managements.data : [],
    discharge: (discharge.success ? discharge.data[0] : undefined) ?? null,
    safetyWindowMinutes: window.success
      ? window.data
      : inventory.snapshotSafetyWindowMinutes.parse(undefined),
  };
}

/** Modul DEMO salvat; în producție e mereu «off», orice ar fi în bază. */
export async function readOblioDemoStockMode(
  db: Db,
  env: DemoGuardEnv,
): Promise<OblioDemoStockMode> {
  if (!isDemoPaymentAllowed(env)) return "off";
  const row = await db.setting.findUnique({ where: { key: OBLIO_DEMO_STOCK_KEY } });
  return row?.value === "on" || row?.value === "fail" ? row.value : "off";
}

export async function writeOblioDemoStockMode(
  db: Db,
  env: DemoGuardEnv,
  mode: OblioDemoStockMode,
): Promise<void> {
  if (mode !== "off" && !isDemoPaymentAllowed(env)) {
    throw new IntegrationError(
      "INVOICE_NOT_CONFIGURED",
      "Stocul DEMO nu este disponibil în această instalare",
    );
  }
  await db.setting.upsert({
    where: { key: OBLIO_DEMO_STOCK_KEY },
    create: { key: OBLIO_DEMO_STOCK_KEY, group: "stockState", value: mode },
    update: { value: mode },
  });
}

/**
 * Stoc inventat (doar dezvoltare): o cantitate fixă între 0 și 19 pentru fiecare produs gestionat, cu excepția primului după SKU,
 * lăsat intenționat fără stoc (ca să se vadă lista «fără stoc din Oblio»). Modul «fail» imită Oblio care nu răspunde.
 */
function demoSource(db: Db, mode: OblioDemoStockMode, warehouseId?: string): OblioStockSource {
  return {
    simulated: true,
    managements: [DEMO_MANAGEMENT],
    async read() {
      if (mode === "fail") {
        throw new IntegrationError(
          "INVOICE_PROVIDER_UNREACHABLE",
          "Oblio nu poate fi contactat (cădere simulată DEMO)",
        );
      }
      const warehouse = await db.warehouse.findFirst({
        where: warehouseId ? { id: warehouseId } : { isDefault: true },
        select: { id: true },
      });
      const variants = warehouse ? await loadSyncVariants(db as PrismaClient, warehouse.id) : [];
      const managed = variants
        .filter((variant) => variant.manageStock)
        .sort((a, b) => a.sku.localeCompare(b.sku));
      return {
        available: [DEMO_MANAGEMENT],
        products: managed.slice(1).map((variant) => ({
          code: variant.sku,
          unit: variant.expectedUnit ?? "buc",
          stock: [
            {
              ...DEMO_MANAGEMENT,
              quantity: String((createHash("sha256").update(variant.sku).digest()[0] ?? 0) % 20),
            },
          ],
        })),
      };
    },
  };
}

export function createOblioStockSource(deps: {
  db: Db;
  env: DemoGuardEnv;
  config: InvoicingConfigService;
  warehouseId?: string;
}): () => Promise<OblioStockSource | null> {
  return async () => {
    const mode = await readOblioDemoStockMode(deps.db, deps.env);
    if (mode !== "off") return demoSource(deps.db, mode, deps.warehouseId);
    const account = await deps.config.oblioAccount(undefined, { maxWaitMs: READ_MAX_WAIT_MS });
    if (!account) return null;
    if (!(await deps.config.state("oblio")).values["cif"]) return null;
    return {
      simulated: false,
      async read() {
        const available = await account.listManagements();
        const products = await account.readProducts();
        return { available, products };
      },
    };
  };
}

/** Citirea automată are ce face? (Oblio complet și gestiuni alese, sau stocul DEMO pornit.) */
export async function isOblioStockSyncConfigured(deps: {
  db: Db;
  env: DemoGuardEnv;
  config: InvoicingConfigService;
}): Promise<boolean> {
  const source = await createOblioStockSource(deps)();
  if (!source) return false;
  return source.simulated || (await readOblioStockSettings(deps.db)).managements.length > 0;
}

const RELEASE = `
if redis.call('GET', KEYS[1]) == ARGV[1] then return redis.call('DEL', KEYS[1]) end
return 0`;

/**
 * O singură citire de stoc odată, în toate procesele. Dacă Redis nu răspunde, citirea merge mai departe: aplicarea e sigură și
 * singură (poza mai veche e refuzată întreagă).
 */
export class RedisSyncLock implements SyncLock {
  constructor(
    private readonly redis: Pick<Redis, "set" | "eval">,
    private readonly key = "ecom:oblio:stock-sync",
    private readonly ttlMs = 15 * 60_000,
  ) {}

  async acquire(): Promise<(() => Promise<void>) | null> {
    const token = randomUUID();
    try {
      const got = await this.redis.set(this.key, token, "PX", this.ttlMs, "NX");
      if (got !== "OK") return null;
    } catch {
      return async () => undefined;
    }
    return async () => {
      try {
        await this.redis.eval(RELEASE, 1, this.key, token);
      } catch {
        // lacătul expiră singur
      }
    };
  }
}

export function createOblioStockSync(deps: {
  db: PrismaClient;
  env: DemoGuardEnv;
  config: InvoicingConfigService;
  redis: Pick<Redis, "set" | "eval">;
  now?: () => Date;
}): OblioStockSync {
  return new OblioStockSync({
    db: deps.db,
    audit: new AuditService(createPrismaAuditStore(deps.db)),
    settings: () => readOblioStockSettings(deps.db),
    source: createOblioStockSource(deps),
    lock: new RedisSyncLock(deps.redis),
    ...(deps.now ? { now: deps.now } : {}),
  });
}
