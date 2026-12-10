import type { CartView, ListedProduct, ProductPageData } from "@ecom/core";
import {
  GA4_LIST_MAX,
  GA4_PIECE_UNIT,
  ga4Event,
  ga4LineItem,
  type Ga4Event,
  type Ga4Item,
} from "@ecom/shared";
import type { PublicItem } from "./analytics-client";

/**
 * Evenimentele GA4 construite pe SERVER din date deja pregătite (Faza 17d): pagina produsului, lista dintr-o categorie, coșul și
 * finalizarea. Prețurile sunt cele afișate public (pagina, lista) sau cele din motorul de prețuri (coș); NIMIC nu se calculează în
 * browser. Cu un grup cu preț special pe coș nu se trimite nimic: prețul de grup nu iese niciodată din magazin. Fără coduri de
 * reducere, fără email, fără identificatori de persoană.
 */

const ONE_UNIT_TICKS = "10000";

/** Bucăți întregi vândute la preț pe bucată: doar atunci prețul public al paginii e prețul unei bucăți. */
const soldByPiece = (sale: ProductPageData["variants"][number]["sale"]): boolean =>
  sale.basis === "unit" && sale.unitSymbol === GA4_PIECE_UNIT && sale.unitDecimals === 0;

export function productEventFor(
  product: ProductPageData,
  currency: string,
): { event: Ga4Event | null; known: PublicItem[] } {
  const category = product.trail.at(-1)?.name ?? null;
  const brand = product.brand?.name ?? null;
  const known: PublicItem[] = product.variants.map((variant) => ({
    sku: variant.sku,
    brand,
    category,
    pieceUnitPriceMinor: soldByPiece(variant.sale) ? variant.price.amount : null,
  }));
  const shown = product.variants.find((variant) => variant.isDefault) ?? product.variants[0];
  if (!shown) return { event: null, known };
  const event = ga4Event("view_item", {
    currency,
    valueMinor: shown.price.amount,
    items: [
      ga4LineItem({
        sku: shown.sku,
        title: product.title,
        variantLabel: shown.label === "" ? null : shown.label,
        brand,
        category,
        basis: shown.sale.basis,
        unitSymbol: shown.sale.unitSymbol,
        unitDecimals: shown.sale.unitDecimals,
        quantityTicks: ONE_UNIT_TICKS,
        unitPriceMinor: shown.price.amount,
        lineTotalMinor: shown.price.amount,
      }),
    ],
  });
  return { event, known };
}

export function listEventFor(
  products: readonly ListedProduct[],
  skuByProductId: ReadonlyMap<string, string>,
  listName: string,
  categoryName: string | null,
  currency: string,
): Ga4Event | null {
  const items: Ga4Item[] = [];
  for (const product of products) {
    const sku = skuByProductId.get(product.id);
    if (sku === undefined) continue;
    items.push(
      ga4LineItem({
        sku,
        title: product.title,
        variantLabel: null,
        brand: product.brandName,
        category: categoryName,
        basis: "unit",
        unitSymbol: GA4_PIECE_UNIT,
        unitDecimals: 0,
        quantityTicks: ONE_UNIT_TICKS,
        unitPriceMinor: product.price?.amount ?? null,
        lineTotalMinor: product.price?.amount ?? null,
      }),
    );
    if (items.length === GA4_LIST_MAX) break;
  }
  return items.length === 0 ? null : ga4Event("view_item_list", { currency, items, listName });
}

export function cartEventFor(
  name: "view_cart" | "begin_checkout",
  view: CartView,
  currency: string,
): Ga4Event | null {
  if (view.group !== null) return null;
  const items = view.lines
    .filter((line) => line.included)
    .map((line) =>
      ga4LineItem({
        sku: line.sku,
        title: line.productTitle,
        variantLabel: line.variantLabel,
        brand: null,
        category: null,
        basis: line.basis,
        unitSymbol: line.unit.symbol,
        unitDecimals: line.unit.decimals,
        quantityTicks: line.quantityTicks,
        unitPriceMinor: line.pricing?.unitPriceMinor ?? null,
        lineTotalMinor: line.pricing?.totalMinor ?? null,
      }),
    );
  if (items.length === 0) return null;
  return ga4Event(name, { currency, valueMinor: view.totals.totalMinor, items });
}
