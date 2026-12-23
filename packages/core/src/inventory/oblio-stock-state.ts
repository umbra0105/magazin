import { z } from "zod";
import type { Prisma, PrismaClient } from "@ecom/db";

/**
 * Ce se ține minte despre citirea stocului din Oblio (rând de stare în `setting`, grupul `stockState`, rescris la fiecare citire): ultima încercare, ultima
 * reușită, produsele fără stoc și ce se poate descărca la facturare. Citirea eșuată păstrează datele ultimei reușite.
 */
type Db = PrismaClient | Prisma.TransactionClient;

export const OBLIO_STOCK_STATE_KEY = "stockState.oblio.lastRead";
/** Cât din lista «fără stoc din Oblio» se păstrează (totalul rămâne în contoare). */
export const OBLIO_MISSING_LIMIT = 2000;

const counters = z.object({
  products: z.number(),
  matched: z.number(),
  changed: z.number(),
  unchanged: z.number(),
  missing: z.number(),
  unknown: z.number(),
  unmanaged: z.number(),
  warnings: z.number(),
});

const management = z.object({ workStation: z.string(), management: z.string() });

const stateSchema = z.object({
  attemptAt: z.string(),
  error: z.string().nullable().default(null),
  success: z
    .object({
      takenAt: z.string(),
      simulated: z.boolean().default(false),
      counters,
      missing: z.array(
        z.object({
          variantId: z.string(),
          sku: z.string(),
          label: z.string(),
          reason: z.string(),
          /** Avea deja un stoc primit dintr-o citire anterioară. */
          hadStock: z.boolean().default(false),
          current: z.string().nullable().default(null),
        }),
      ),
      discharge: management.nullable().default(null),
      dischargeable: z.record(z.string(), z.string()).default({}),
    })
    .nullable()
    .default(null),
});

export type OblioStockState = z.infer<typeof stateSchema>;
export type OblioStockSuccess = NonNullable<OblioStockState["success"]>;

export async function readOblioStockState(db: Db): Promise<OblioStockState | null> {
  const row = await db.setting.findUnique({ where: { key: OBLIO_STOCK_STATE_KEY } });
  const parsed = stateSchema.safeParse(row?.value);
  return parsed.success ? parsed.data : null;
}

export async function writeOblioStockState(db: Db, state: OblioStockState): Promise<void> {
  const value = state as unknown as Prisma.InputJsonValue;
  await db.setting.upsert({
    where: { key: OBLIO_STOCK_STATE_KEY },
    create: { key: OBLIO_STOCK_STATE_KEY, group: "stockState", value },
    update: { value },
  });
}

/**
 * Poate factura să descarce gestiunea? Doar dacă ultima citire REALĂ (din aceeași gestiune de descărcare) a văzut destul stoc
 * pentru fiecare variantă. Altfel documentul se emite fără descărcare, iar bucățile rămân «angajate».
 */
export function oblioCanDischarge(
  state: OblioStockState | null,
  discharge: { workStation: string; management: string } | null,
  needs: ReadonlyMap<string, bigint>,
): boolean {
  const success = state?.success;
  if (!success || success.simulated || !discharge || !success.discharge || needs.size === 0) {
    return false;
  }
  if (
    success.discharge.workStation !== discharge.workStation ||
    success.discharge.management !== discharge.management
  ) {
    return false;
  }
  return [...needs].every(([variantId, ticks]) => {
    const available = success.dischargeable[variantId];
    return available !== undefined && ticks <= BigInt(available);
  });
}
