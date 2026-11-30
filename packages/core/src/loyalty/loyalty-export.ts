import type { Db } from "../db-tx";
import { readBalance } from "./ledger";
import { readLoyaltySettings } from "./loyalty-settings";
import { pendingPoints } from "./order-loyalty";

/**
 * Punctele clientului în exportul datelor contului (GDPR): soldul, punctele în așteptare cu data, TOT istoricul de mișcări și
 * loturile cu data lor de expirare. Câmpurile se aleg explicit: fără motivul ajustărilor manuale (notă internă, ca în pagina
 * din cont; întrebare deschisă în `INTREBARI-AVOCAT`), fără cine le-a făcut și fără identificatori interni. Totul se citește
 * după contul clientului. `null` = nimic de adăugat (program oprit sau client fără puncte), iar exportul rămâne neschimbat.
 */
export interface LoyaltyExport {
  balance: number;
  pending: Array<{ order: string; points: number; availableAt: string }>;
  history: Array<{
    type: string;
    points: number;
    date: string;
    order: string | null;
    balanceAfter: number;
  }>;
  lots: Array<{ points: number; remaining: number; createdAt: string; expiresAt: string }>;
}

export async function buildLoyaltyExport(
  db: Db,
  customerId: string,
): Promise<LoyaltyExport | null> {
  if (!(await readLoyaltySettings(db)).active) return null;
  const rows = await db.loyaltyTransaction.findMany({
    where: { customerId },
    orderBy: { seq: "asc" },
    select: { type: true, points: true, createdAt: true, orderId: true, balanceAfter: true },
  });
  const pending = await pendingPoints(db, customerId);
  if (rows.length === 0 && pending.length === 0) return null;
  const orders = await db.order.findMany({
    where: {
      id: { in: rows.flatMap((row) => (row.orderId ? [row.orderId] : [])) },
      loyaltyCustomerId: customerId,
    },
    select: { id: true, number: true },
  });
  const numbers = new Map(orders.map((order) => [order.id, order.number]));
  const lots = await db.loyaltyLot.findMany({
    where: { customerId },
    orderBy: [{ createdAt: "asc" }, { expiresAt: "asc" }, { id: "asc" }],
    select: { points: true, remaining: true, createdAt: true, expiresAt: true },
  });
  return {
    balance: await readBalance(db, customerId),
    pending: pending.map((row) => ({
      order: row.orderNumber,
      points: row.points,
      availableAt: row.availableAt.toISOString(),
    })),
    history: rows.map((row) => ({
      type: row.type,
      points: row.points,
      date: row.createdAt.toISOString(),
      order: row.orderId ? (numbers.get(row.orderId) ?? null) : null,
      balanceAfter: row.balanceAfter,
    })),
    lots: lots.map((lot) => ({
      points: lot.points,
      remaining: lot.remaining,
      createdAt: lot.createdAt.toISOString(),
      expiresAt: lot.expiresAt.toISOString(),
    })),
  };
}
