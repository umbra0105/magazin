import type { Db } from "../db-tx";
import { resolveDeliveredAt } from "../returns/return-delivery";

/**
 * Insigna «Achiziție verificată» și produsele de evaluat. Calculate NUMAI pe server, din comenzile contului:
 *  - o comandă a clientului cu o linie a produsului (orice variantă), nici anulată, nici returnată integral;
 *  - fizic: livrarea e consemnată (expediere livrată sau eveniment de livrare/ridicare);
 *  - digital: un drept de acces acordat și nerevocat (`DigitalEntitlement`).
 * Clientul nu poate trimite sau influența rezultatul. Doar CITEȘTE comenzile.
 */
const EXCLUDED_ORDER_STATUSES = ["cancelled", "returned", "draft"] as const;
const EXCLUDED_FULFILLMENT = ["cancelled", "returned"] as const;
const ORDERS_SCANNED = 60;

interface CandidateOrder {
  id: string;
  placedAt: Date;
  lines: { isDigital: boolean; variant: { productId: string } | null }[];
}

function candidateOrders(
  db: Db,
  customerId: string,
  productId?: string,
): Promise<CandidateOrder[]> {
  return db.order.findMany({
    where: {
      customerId,
      status: { notIn: [...EXCLUDED_ORDER_STATUSES] },
      fulfillmentStatus: { notIn: [...EXCLUDED_FULFILLMENT] },
      ...(productId && { lines: { some: { variant: { productId } } } }),
    },
    orderBy: [{ placedAt: "desc" }, { id: "desc" }],
    take: ORDERS_SCANNED,
    select: {
      id: true,
      placedAt: true,
      lines: { select: { isDigital: true, variant: { select: { productId: true } } } },
    },
  });
}

/** Produsele (cu comanda) pentru care clientul poate primi insigna, cele mai recente primele. */
async function justifiedProducts(
  db: Db,
  customerId: string,
  orders: CandidateOrder[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const digitalProducts = new Set<string>();
  for (const order of orders) {
    for (const line of order.lines) {
      if (line.isDigital && line.variant) digitalProducts.add(line.variant.productId);
    }
  }
  const entitled =
    digitalProducts.size === 0
      ? new Set<string>()
      : new Set(
          (
            await db.digitalEntitlement.findMany({
              where: {
                customerId,
                productId: { in: [...digitalProducts] },
                revokedAt: null,
              },
              select: { orderId: true, productId: true },
            })
          ).map((entitlement) => `${entitlement.orderId}:${entitlement.productId}`),
        );
  for (const order of orders) {
    let delivered: boolean | undefined;
    for (const line of order.lines) {
      const productId = line.variant?.productId;
      if (!productId || result.has(productId)) continue;
      if (line.isDigital) {
        if (entitled.has(`${order.id}:${productId}`)) result.set(productId, order.id);
        continue;
      }
      delivered ??= (await resolveDeliveredAt(db, order.id)) !== null;
      if (delivered) result.set(productId, order.id);
    }
  }
  return result;
}

/** Comanda cea mai recentă care justifică insigna pentru produs, sau `null` (recenzia apare fără insignă). */
export async function findVerifiedOrderId(
  db: Db,
  customerId: string,
  productId: string,
): Promise<string | null> {
  const orders = await candidateOrders(db, customerId, productId);
  const justified = await justifiedProducts(db, customerId, orders);
  return justified.get(productId) ?? null;
}

/** Produsele cumpărate și livrate ale clientului, în ordinea celei mai recente comenzi: baza listei «De evaluat». */
export async function listPurchasedProductIds(db: Db, customerId: string): Promise<string[]> {
  const orders = await candidateOrders(db, customerId);
  return [...(await justifiedProducts(db, customerId, orders)).keys()];
}
