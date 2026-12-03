import type { ContentProductOption } from "@ecom/core";
import type { ChosenProductView } from "./cms-products";
import { getCatalogReader } from "./storefront-catalog";

/**
 * Produsele din editorul unei colecții, cu semnul «se vede în magazin»: regula listelor publice (pagina colecției arată și
 * produsele indisponibile), citită fără cache, ca administratorul să vadă starea de acum.
 */
export async function withListVisibility(
  products: readonly ContentProductOption[],
): Promise<ChosenProductView[]> {
  const visible = await getCatalogReader().publicIds(products.map((product) => product.id));
  return products.map((product) => ({ ...product, visible: visible.has(product.id) }));
}
