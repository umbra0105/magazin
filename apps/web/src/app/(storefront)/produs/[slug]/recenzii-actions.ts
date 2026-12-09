"use server";

import { z } from "zod";
import { parseReviewSort } from "@ecom/core";
import { getDb } from "@ecom/db";
import { readProductReviews, type PublicReviewsView } from "@/lib/review-ratings";

/**
 * Pagina următoare de recenzii de pe pagina produsului (sortare și paginare). Citire PUBLICĂ: doar recenzii aprobate, doar câmpuri
 * publice, doar pentru un produs activ și doar cu funcția `reviews` pornită. Fără sesiune, fără date personale.
 */
const input = z.object({
  productId: z.string().min(1).max(64),
  sort: z.string().max(20),
  page: z.number().int().min(1).max(10_000),
});

export type LoadReviewsResult = { ok: true; view: PublicReviewsView } | { ok: false };

export async function loadProductReviews(raw: unknown): Promise<LoadReviewsResult> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false };
  const product = await getDb().product.findFirst({
    where: { id: parsed.data.productId, status: "active" },
    select: { id: true },
  });
  if (!product) return { ok: false };
  const data = await readProductReviews(
    product.id,
    parseReviewSort(parsed.data.sort),
    parsed.data.page,
  );
  return data ? { ok: true, view: data.view } : { ok: false };
}
