import type { Prisma, PrismaClient } from "@ecom/db";

type Db = PrismaClient | Prisma.TransactionClient;

/** SKU-ul variantei implicite (altfel al primei variante) pentru fiecare produs dat, dintr-o singură interogare. Doar SKU-ul: nimic altceva din variantă. */
export async function readDefaultSkus(
  db: Db,
  productIds: readonly string[],
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (productIds.length === 0) return result;
  const rows = await db.productVariant.findMany({
    where: { productId: { in: [...productIds] } },
    orderBy: [{ position: "asc" }, { id: "asc" }],
    select: { productId: true, sku: true, isDefault: true },
  });
  for (const row of rows) {
    // prima variantă întâlnită e rezerva; cea implicită o înlocuiește
    if (row.isDefault || !result.has(row.productId)) result.set(row.productId, row.sku);
  }
  return result;
}
