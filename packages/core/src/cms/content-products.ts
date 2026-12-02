import { Prisma } from "@ecom/db";
import type { Db } from "../db-tx";

/**
 * Produsele din editorul de conținut (blocul «Produse», sursa «alese manual»). Ies DOAR identificatorul, titlul și SKU-ul
 * variantei implicite: niciun preț, niciun cost. Ce se vede în magazin decide cititorul public al catalogului, nu lista asta.
 */
export interface ContentProductOption {
  id: string;
  title: string;
  sku: string;
}

export const CONTENT_PRODUCT_SEARCH_LIMIT = 12;
const MAX_QUERY = 80;

const escapeLike = (value: string): string => value.replace(/[\\%_]/g, (c) => `\\${c}`);

/** Produsele nesterse (și ciornele: se pot alege dinainte) al căror nume sau SKU conține textul, fără diacritice. */
export async function searchContentProducts(
  db: Db,
  query: string,
): Promise<ContentProductOption[]> {
  const text = query.trim().slice(0, MAX_QUERY);
  if (text.length < 2) return [];
  const pattern = `%${escapeLike(text)}%`;
  const rows = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT p.id FROM product p
    WHERE p."deletedAt" IS NULL AND (
      f_unaccent(lower(p.title)) LIKE f_unaccent(lower(${pattern}))
      OR EXISTS (SELECT 1 FROM product_variant v WHERE v."productId" = p.id
        AND f_unaccent(lower(v.sku)) LIKE f_unaccent(lower(${pattern}))))
    ORDER BY lower(p.title), p.id
    LIMIT ${CONTENT_PRODUCT_SEARCH_LIMIT}`);
  return readContentProducts(
    db,
    rows.map((row) => row.id),
  );
}

/** Produsele cu identificatorii dați, în ordinea lor; și cele șterse (ca să poată fi scoase din bloc). */
export async function readContentProducts(
  db: Db,
  ids: readonly string[],
): Promise<ContentProductOption[]> {
  if (ids.length === 0) return [];
  const rows = await db.product.findMany({
    where: { id: { in: [...ids] } },
    select: {
      id: true,
      title: true,
      variants: {
        select: { sku: true },
        orderBy: [{ isDefault: "desc" }, { sku: "asc" }],
        take: 1,
      },
    },
  });
  const byId = new Map(rows.map((row) => [row.id, row]));
  return ids.flatMap((id) => {
    const row = byId.get(id);
    return row ? [{ id: row.id, title: row.title, sku: row.variants[0]?.sku ?? "" }] : [];
  });
}
