import type { PublicAvailability, VisibleStockState } from "@ecom/core";

/**
 * Date structurate JSON-LD (docs/19 §1), construite pe SERVER din aceleași date ca pagina: prețul și disponibilitatea din JSON-LD
 * sunt exact cele afișate (nu se recalculează altundeva). Funcții pure. `jsonLdText` scoate `<` din text (`<`), ca nicio valoare
 * din baza de date să nu poată închide eticheta `<script>`.
 */

export type JsonLd = Record<string, unknown>;

export function jsonLdText(data: JsonLd | JsonLd[]): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** Bani (întreg, unități minore) → «199.00», fără rotunjiri și fără `float`. */
export function priceDecimal(minor: number): string {
  const abs = Math.abs(minor);
  return `${minor < 0 ? "-" : ""}${Math.trunc(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}

const AVAILABILITY: Record<VisibleStockState, string> = {
  in_stock: "https://schema.org/InStock",
  limited: "https://schema.org/LimitedAvailability",
  on_order: "https://schema.org/BackOrder",
  unavailable: "https://schema.org/OutOfStock",
};

export const schemaAvailability = (a: Pick<PublicAvailability, "state">): string =>
  AVAILABILITY[a.state];

const abs = (base: string, path: string): string => `${base.replace(/\/+$/, "")}${path}`;

/** `Article` pentru un articol de blog: aceleași date ca pagina. */
export function articleLd(input: {
  base: string;
  href: string;
  headline: string;
  description: string | null;
  published: string;
  modified: string;
  author: string;
  image: string | null;
}): JsonLd {
  const image = input.image
    ? input.image.startsWith("/")
      ? abs(input.base, input.image)
      : input.image
    : null;
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: input.headline,
    ...(input.description ? { description: input.description } : {}),
    datePublished: input.published,
    dateModified: input.modified,
    author: { "@type": "Person", name: input.author },
    mainEntityOfPage: abs(input.base, input.href),
    ...(image ? { image: [image] } : {}),
  };
}

/** `CreativeWork` pentru o lucrare din portofoliu: aceleași date ca pagina, doar ce e completat. */
export function workLd(input: {
  base: string;
  href: string;
  name: string;
  description: string | null;
  published: string;
  modified: string;
  locality: string | null;
  images: readonly string[];
}): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "CreativeWork",
    name: input.name,
    ...(input.description ? { description: input.description } : {}),
    datePublished: input.published,
    dateModified: input.modified,
    mainEntityOfPage: abs(input.base, input.href),
    ...(input.locality ? { locationCreated: { "@type": "Place", name: input.locality } } : {}),
    ...(input.images.length > 0
      ? {
          image: input.images.map((src) => (src.startsWith("/") ? abs(input.base, src) : src)),
        }
      : {}),
  };
}

/** `FAQPage` doar din întrebările afișate (cele publicate); răspunsul e HTML-ul curățat din pagină. */
export function faqLd(items: readonly { question: string; answerHtml: string }[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: { "@type": "Answer", text: item.answerHtml },
    })),
  };
}

export function breadcrumbList(base: string, items: { name: string; href: string }[]): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: abs(base, item.href),
    })),
  };
}

export function itemList(
  base: string,
  items: { name: string; href: string }[],
  offset = 0,
): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: offset + index + 1,
      name: item.name,
      url: abs(base, item.href),
    })),
  };
}

/** O recenzie afișată pe prima pagină a listei de recenzii a produsului (Faza 17d): doar ce vede și vizitatorul. */
export interface ReviewLdInput {
  rating: number;
  title: string | null;
  body: string;
  /** Numele afișat ales de client (niciodată emailul). */
  displayName: string;
  /** ISO 8601. */
  publishedAt: string;
}

export interface ProductLdInput {
  base: string;
  href: string;
  name: string;
  description: string | undefined;
  images: string[];
  brand: string | null;
  currency: string;
  variants: {
    sku: string;
    ean: string | null;
    amount: number;
    availability: PublicAvailability;
    /** ISO 8601: capătul ferestrei promoției ACTIVE (doar când promoția e activă și afișată). */
    priceValidUntil?: string | null;
  }[];
  /** Sumarul din recenziile aprobate (Faza 17b), doar cu funcția `reviews` pornită; fără recenzii, nu apare. */
  rating?: { averageTenths: number | null; count: number } | null;
  reviews?: readonly ReviewLdInput[];
  /** Politica de retur din setări (`returns.windowDays`), doar când există și produsul se poate returna. */
  returnPolicy?: { country: string; days: number } | null;
}

/** Zecimi de stea → număr (45 → 4.5), din întregi. */
const tenthsToRating = (tenths: number): number =>
  Number(`${(tenths - (tenths % 10)) / 10}.${tenths % 10}`);

const ratingLd = (value: number) => ({
  "@type": "Rating",
  ratingValue: value,
  bestRating: 5,
  worstRating: 1,
});

/** `Product` cu o `Offer` pe variantă (prețul afișat și disponibilitatea vizibilă); fără costuri și fără cantități de stoc. */
export function productLd(input: ProductLdInput): JsonLd {
  const offers = input.variants.map((variant) => ({
    "@type": "Offer",
    sku: variant.sku,
    url: abs(input.base, input.href),
    price: priceDecimal(variant.amount),
    priceCurrency: input.currency,
    availability: schemaAvailability(variant.availability),
    itemCondition: "https://schema.org/NewCondition",
    ...(variant.priceValidUntil ? { priceValidUntil: variant.priceValidUntil.slice(0, 10) } : {}),
    ...(input.returnPolicy
      ? {
          hasMerchantReturnPolicy: {
            "@type": "MerchantReturnPolicy",
            applicableCountry: input.returnPolicy.country,
            returnPolicyCategory: "https://schema.org/MerchantReturnFiniteReturnWindow",
            merchantReturnDays: input.returnPolicy.days,
          },
        }
      : {}),
  }));
  const rated = input.rating && input.rating.count > 0 && input.rating.averageTenths !== null;
  return {
    "@context": "https://schema.org",
    "@type": "Product",
    name: input.name,
    ...(input.description ? { description: input.description } : {}),
    ...(input.images.length > 0 ? { image: input.images } : {}),
    ...(input.variants[0] ? { sku: input.variants[0].sku } : {}),
    ...(input.variants[0]?.ean ? { gtin: input.variants[0].ean } : {}),
    ...(input.brand ? { brand: { "@type": "Brand", name: input.brand } } : {}),
    ...(offers.length === 1 ? { offers: offers[0] } : offers.length > 1 ? { offers } : {}),
    ...(rated && input.rating
      ? {
          aggregateRating: {
            "@type": "AggregateRating",
            ratingValue: tenthsToRating(input.rating.averageTenths as number),
            reviewCount: input.rating.count,
            bestRating: 5,
            worstRating: 1,
          },
        }
      : {}),
    ...(rated && input.reviews && input.reviews.length > 0
      ? {
          review: input.reviews.map((review) => ({
            "@type": "Review",
            author: { "@type": "Person", name: review.displayName },
            datePublished: review.publishedAt.slice(0, 10),
            ...(review.title ? { name: review.title } : {}),
            reviewBody: review.body,
            reviewRating: ratingLd(review.rating),
          })),
        }
      : {}),
  };
}

export function organizationLd(input: {
  base: string;
  name: string;
  legalName: string;
  logo: string | null;
  address: { street: string; city: string; county: string; postalCode: string; country: string };
  phone: string;
  email: string;
}): JsonLd {
  const hasAddress = Boolean(input.address.street || input.address.city);
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: input.name,
    url: abs(input.base, "/"),
    ...(input.legalName ? { legalName: input.legalName } : {}),
    ...(input.logo ? { logo: input.logo } : {}),
    ...(hasAddress
      ? {
          address: {
            "@type": "PostalAddress",
            ...(input.address.street ? { streetAddress: input.address.street } : {}),
            ...(input.address.city ? { addressLocality: input.address.city } : {}),
            ...(input.address.county ? { addressRegion: input.address.county } : {}),
            ...(input.address.postalCode ? { postalCode: input.address.postalCode } : {}),
            ...(input.address.country ? { addressCountry: input.address.country } : {}),
          },
        }
      : {}),
    ...(input.phone || input.email
      ? {
          contactPoint: {
            "@type": "ContactPoint",
            contactType: "customer service",
            ...(input.phone ? { telephone: input.phone } : {}),
            ...(input.email ? { email: input.email } : {}),
          },
        }
      : {}),
  };
}

/** `WebSite` cu `SearchAction` spre adresa REALĂ de căutare (`/cautare?q=`). */
export function websiteLd(base: string, name: string): JsonLd {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name,
    url: abs(base, "/"),
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: abs(base, "/cautare?q={search_term_string}") },
      "query-input": "required name=search_term_string",
    },
  };
}

/**
 * `LocalBusiness` pe pagina de contact (Faza 17d): numele, adresa, telefonul și emailul din setări. Fără adresă (nici stradă, nici
 * oraș), nu există: n-ar avea ce spune. Câmpurile goale lipsesc.
 */
export function localBusinessLd(input: {
  base: string;
  name: string;
  legalName: string;
  logo: string | null;
  address: { street: string; city: string; county: string; postalCode: string; country: string };
  phone: string;
  email: string;
}): JsonLd | null {
  const a = input.address;
  if (a.street.trim() === "" && a.city.trim() === "") return null;
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: input.name,
    url: abs(input.base, "/"),
    ...(input.legalName ? { legalName: input.legalName } : {}),
    ...(input.logo ? { image: input.logo } : {}),
    address: {
      "@type": "PostalAddress",
      ...(a.street ? { streetAddress: a.street } : {}),
      ...(a.city ? { addressLocality: a.city } : {}),
      ...(a.county ? { addressRegion: a.county } : {}),
      ...(a.postalCode ? { postalCode: a.postalCode } : {}),
      ...(a.country ? { addressCountry: a.country } : {}),
    },
    ...(input.phone ? { telephone: input.phone } : {}),
    ...(input.email ? { email: input.email } : {}),
  };
}
