import { escapeXml } from "@ecom/shared";

/**
 * Feed-ul Google Merchant, RSS 2.0 cu spațiul de nume `g:` (Faza 17d). Funcții pure: primesc elemente deja pregătite și întorc
 * textul XML. TOATE valorile trec prin `escapeXml` (care scoate și caracterele nepermise de XML 1.0). Tipul `FeedItem` e
 * LISTA ÎNCHISĂ a câmpurilor care pot ieși: nu are câmp de cost, de stoc sau de preț pe grup, deci nu poate ajunge în fișier.
 */

export type FeedAvailability = "in_stock" | "out_of_stock" | "backorder";

export interface FeedItem {
  /** SKU-ul variantei, exact. */
  id: string;
  /** Același pentru variantele aceluiași produs; `null` la produsul fără variante. */
  itemGroupId: string | null;
  title: string;
  description: string;
  link: string;
  imageLink: string;
  additionalImageLinks: readonly string[];
  availability: FeedAvailability;
  /** ISO 8601, doar la `backorder`. */
  availabilityDate: string | null;
  /** «199.00 RON»: prețul întreg; cu promoție activă, prețul tăiat al paginii. */
  price: string;
  /** Prețul curent redus, doar când promoția e activă ȘI vitrina o arată. */
  salePrice: string | null;
  salePriceEffectiveDate: string | null;
  brand: string | null;
  /** `null` fără EAN valid: nu se scrie `g:gtin`, iar rândul primește `g:identifier_exists` = no. */
  gtin: string | null;
  mpn: string | null;
  condition: "new";
  googleProductCategory: string | null;
  productType: string | null;
  shippingWeight: string | null;
}

export interface FeedChannel {
  title: string;
  link: string;
  description: string;
}

/** Google acceptă cel mult 10 imagini suplimentare. */
export const FEED_ADDITIONAL_IMAGES_MAX = 10;

const tag = (name: string, value: string): string =>
  `      <g:${name}>${escapeXml(value)}</g:${name}>`;

function renderItem(item: FeedItem): string {
  const lines = [
    tag("id", item.id),
    ...(item.itemGroupId === null ? [] : [tag("item_group_id", item.itemGroupId)]),
    `      <title>${escapeXml(item.title)}</title>`,
    `      <description>${escapeXml(item.description)}</description>`,
    `      <link>${escapeXml(item.link)}</link>`,
    tag("image_link", item.imageLink),
    ...item.additionalImageLinks
      .slice(0, FEED_ADDITIONAL_IMAGES_MAX)
      .map((url) => tag("additional_image_link", url)),
    tag("availability", item.availability),
    ...(item.availabilityDate === null ? [] : [tag("availability_date", item.availabilityDate)]),
    tag("price", item.price),
    ...(item.salePrice === null ? [] : [tag("sale_price", item.salePrice)]),
    ...(item.salePriceEffectiveDate === null
      ? []
      : [tag("sale_price_effective_date", item.salePriceEffectiveDate)]),
    ...(item.brand === null ? [] : [tag("brand", item.brand)]),
    ...(item.gtin === null ? [] : [tag("gtin", item.gtin)]),
    ...(item.mpn === null ? [] : [tag("mpn", item.mpn)]),
    ...(item.gtin === null ? [tag("identifier_exists", "no")] : []),
    tag("condition", item.condition),
    ...(item.googleProductCategory === null
      ? []
      : [tag("google_product_category", item.googleProductCategory)]),
    ...(item.productType === null ? [] : [tag("product_type", item.productType)]),
    ...(item.shippingWeight === null ? [] : [tag("shipping_weight", item.shippingWeight)]),
  ];
  return `    <item>\n${lines.join("\n")}\n    </item>`;
}

export function renderGoogleFeed(channel: FeedChannel, items: readonly FeedItem[]): string {
  const head = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    "  <channel>",
    `    <title>${escapeXml(channel.title)}</title>`,
    `    <link>${escapeXml(channel.link)}</link>`,
    `    <description>${escapeXml(channel.description)}</description>`,
  ];
  return `${[...head, ...items.map(renderItem), "  </channel>", "</rss>"].join("\n")}\n`;
}
