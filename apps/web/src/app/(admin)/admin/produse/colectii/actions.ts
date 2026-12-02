"use server";

import { z } from "zod";
import { getCollectionService } from "@/lib/catalog";
import { withListVisibility } from "@/lib/collection-products";
import { productFailure as failure } from "@/lib/product-action-support";
import { withPermission } from "@/lib/session";

/**
 * Acțiunile colecțiilor (Faza 16c). Scrierile cer `products.write`, verificat aici ȘI în serviciu; validarea, auditul și
 * invalidarea cache-ului sunt în serviciu.
 */

const id = z.string().min(1).max(40);
const META = { entity: "collection" } as const;

export const createCollection = withPermission(
  "products.write",
  async (input: unknown, subject) => {
    try {
      const created = await getCollectionService().create(subject, input);
      return { ok: true as const, id: created.id };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "collection.create", ...META },
);

/** «Salvează» din editor: datele colecției și, apoi, lista produselor în ordinea de pe ecran. */
export const saveCollection = withPermission(
  "products.write",
  async (input: unknown, subject) => {
    try {
      const {
        id: collectionId,
        productIds,
        ...details
      } = z.looseObject({ id, productIds: z.unknown() }).parse(input);
      const service = getCollectionService();
      await service.update(subject, collectionId, details);
      await service.setProducts(subject, collectionId, { productIds });
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "collection.update", ...META },
);

export const deleteCollection = withPermission(
  "products.write",
  async (input: unknown, subject) => {
    try {
      await getCollectionService().delete(subject, z.object({ id }).parse(input).id);
      return { ok: true as const };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "collection.delete", ...META },
);

/** Căutarea produselor de atașat: doar titlu, SKU și dacă apar în magazin. */
export const searchCollectionProducts = withPermission(
  "products.write",
  async (input: unknown, subject) => {
    try {
      const { q } = z.object({ q: z.string().max(80) }).parse(input);
      const found = await getCollectionService().searchProducts(subject, q);
      return { ok: true as const, products: await withListVisibility(found) };
    } catch (error) {
      return failure(error);
    }
  },
  { action: "collection.products.search", entity: "product" },
);
