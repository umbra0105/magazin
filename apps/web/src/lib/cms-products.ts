import type { ContentProductOption } from "@ecom/core";
import { getCatalogReader, getStorefrontFormat } from "./storefront-catalog";

/** Un produs din editorul de conținut, cu semnul «se vede azi în magazin». */
export type ChosenProductView = ContentProductOption & { visible: boolean };

/**
 * Care dintre produse s-ar arăta într-un bloc «alese manual»: aceeași regulă ca vitrina (cititorul public al catalogului,
 * fără cache, ca administratorul să vadă starea de acum).
 */
export async function withVisibility(
  products: readonly ContentProductOption[],
): Promise<ChosenProductView[]> {
  if (products.length === 0) return [];
  const listed = await getCatalogReader().listChosen(
    products.map((product) => product.id),
    await getStorefrontFormat(),
  );
  const visible = new Set(listed.map((product) => product.id));
  return products.map((product) => ({ ...product, visible: visible.has(product.id) }));
}
