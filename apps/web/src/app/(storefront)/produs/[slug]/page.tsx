import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { loadEnv } from "@ecom/config";
import { VOUCHER_MESSAGE_MAX, getStorefrontDigital, type PageSaleInfo } from "@ecom/core";
import { getDb } from "@ecom/db";
import { QUANTITY_FACTOR, formatQuantity, quantityFromTicks } from "@ecom/shared/quantity";
import { Container, EnergyLabel, SectionHeading } from "@ecom/ui";
import { RichTextView } from "@/components/rich-text/rich-text";
import { Breadcrumbs } from "@/components/storefront/catalog/breadcrumbs";
import { availabilityText } from "@/components/storefront/catalog/availability";
import { ProductGallery } from "@/components/storefront/catalog/product-gallery";
import { ProductGrid } from "@/components/storefront/catalog/product-grid";
import { ProductTabs, type ProductTab } from "@/components/storefront/catalog/product-tabs";
import { LegalGuaranteeNotice } from "@/components/storefront/legal-guarantee";
import { PurchasePanel } from "@/components/storefront/catalog/purchase-panel";
import { SpecsTable } from "@/components/storefront/catalog/specs-table";
import { DownloadsList, PartsTab } from "@/components/storefront/catalog/product-extras";
import { DigitalProductSection } from "@/components/storefront/digital/digital-product-section";
import { ProductRatingLink, ProductReviews } from "@/components/storefront/reviews/product-reviews";
import { AnalyticsEvent } from "@/components/storefront/analytics/analytics-event";
import { JsonLdScript } from "@/components/storefront/json-ld";
import { productEventFor } from "@/lib/analytics-events";
import { readProductReviews } from "@/lib/review-ratings";
import { getFeatureFlags, getSettings } from "@/lib/services";
import { breadcrumbList, productLd } from "@/lib/structured-data";
import { renderDescriptionHtml } from "@/lib/rich-text";
import {
  formatPrice,
  getCatalogReader,
  getProductCached,
  getStorefrontFormat,
} from "@/lib/storefront-catalog";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { telHref } from "@/lib/storefront-chrome-rules";
import { SHOP_PATH, categoryHref, productHref } from "@/lib/storefront-urls";
import { productTitleSize } from "@/lib/storefront-layout";
import { getMessages } from "@/messages";

const m = getMessages().storefront.catalog;

// Pagina de produs e statică și regenerată (ISR): invalidată pe etichete la orice schimbare de catalog și, ca plasă de siguranță
// (stocul se schimbă și din joburi), regenerată cel mult la un minut.
// valoare literală (Next o citește static); aceeași cu CATALOG_REVALIDATE_SECONDS din lib/storefront-catalog
export const revalidate = 60;

type Params = { slug: string };

// Fără pagini generate la build (catalogul se schimbă și baza de date nu e mereu disponibilă la build): lista goală cere totuși
// randarea statică la prima vizită și păstrarea ei în cache (ISR), cu regenerare la expirare sau la invalidarea etichetelor.
export function generateStaticParams(): Params[] {
  return [];
}

function excerpt(text: string | null, max = 160): string | undefined {
  if (!text) return undefined;
  const plain = text
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return plain ? plain.slice(0, max) : undefined;
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const resolved = await getCatalogReader().resolveProduct(slug);
  if (resolved.kind !== "ok" || !resolved.canonical) return {};
  const [format, chrome] = await Promise.all([getStorefrontFormat(), getStorefrontChrome()]);
  const includeDiagram = await getFeatureFlags().isEnabled("partsDiagrams");
  const product = await getProductCached(resolved.canonical, format, includeDiagram);
  if (!product) return {};
  const image = product.gallery[0]?.large;
  return {
    title: product.seoTitle || product.title,
    description:
      product.seoDescription || product.subtitle || excerpt(product.descriptionHtml) || undefined,
    alternates: { canonical: productHref(product.slug) },
    openGraph: {
      siteName: chrome.storeName,
      title: product.seoTitle || product.title,
      type: "website",
      ...(image && {
        images: [{ url: image.src, width: image.width, height: image.height, alt: image.alt }],
      }),
    },
  };
}

export default async function ProductPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const resolved = await getCatalogReader().resolveProduct(slug);
  if (resolved.kind === "missing" || !resolved.canonical) notFound();
  // O singură adresă canonică per produs: altă scriere sau un slug vechi duc (301) la cea curentă.
  if (resolved.kind === "redirect") permanentRedirect(productHref(resolved.canonical));

  const [format, chrome] = await Promise.all([getStorefrontFormat(), getStorefrontChrome()]);
  const includeDiagram = await getFeatureFlags().isEnabled("partsDiagrams");
  // punctele de loialitate (Faza 15b): pagina doar știe dacă să le ceară; cifra vine pe cerere, în afara cache-ului
  const loyaltyOn = await getFeatureFlags().isEnabled("loyalty");
  const product = await getProductCached(resolved.canonical, format, includeDiagram);
  if (!product) notFound();
  // recenziile (Faza 17b): `null` cu funcția oprită, deci nimic nu apare; cu ea pornită, doar recenziile aprobate
  const reviewsRead = await readProductReviews(product.id, "newest", 1);
  // spre componentele de browser pleacă doar sumarul și lista; datele pentru structured data rămân pe server
  const reviewData = reviewsRead ? { summary: reviewsRead.summary, view: reviewsRead.view } : null;
  // politica de retur din setări, doar pentru produsele fizice (cele digitale nu se returnează după acces)
  const [returns, regional, company] = await Promise.all([
    getSettings().getGroup("returns"),
    getSettings().getGroup("regional"),
    getSettings().getGroup("company"),
  ]);

  const descriptionHtml = product.descriptionHtml
    ? await renderDescriptionHtml(product.descriptionHtml)
    : "";
  const defaultVariant = product.variants.find((v) => v.isDefault) ?? product.variants[0];
  // produsul digital: ce primești, modulele și lecția de preview; fără stoc și fără livrare (Faza 14b)
  const digital = product.isDigital ? await getStorefrontDigital(getDb(), product.id) : null;

  const tabs: ProductTab[] = [
    ...(digital
      ? [
          {
            id: "continut-digital",
            label: getMessages().digital.product.sectionTitle,
            content: <DigitalProductSection digital={digital} />,
          },
        ]
      : []),
    ...(descriptionHtml
      ? [
          {
            id: "descriere",
            label: m.product.tabs.description,
            content: <RichTextView html={descriptionHtml} />,
          },
        ]
      : []),
    {
      id: "specificatii",
      label: m.product.tabs.specs,
      content: <SpecsTable rows={product.specs} locale={format.locale} />,
    },
    ...(product.documents.length > 0
      ? [
          {
            id: "descarcari",
            label: m.product.tabs.downloads,
            content: <DownloadsList documents={product.documents} locale={format.locale} />,
          },
        ]
      : []),
    ...(product.spareParts.length > 0 || product.diagram
      ? [
          {
            id: "piese",
            label: m.product.tabs.parts,
            content: (
              <PartsTab diagram={product.diagram} spareParts={product.spareParts} format={format} />
            ),
          },
        ]
      : []),
    ...(hasGpsr(product.gpsr)
      ? [{ id: "siguranta", label: m.product.tabs.safety, content: <Gpsr gpsr={product.gpsr} /> }]
      : []),
  ];

  const appUrl = loadEnv().APP_URL;
  // măsurare (Faza 17d): doar cu Analytics pornit; prețul e cel afișat pe pagină
  const analytics = chrome.analytics ? productEventFor(product, chrome.analytics.currency) : null;
  const trail = [
    { name: m.breadcrumbs.home, href: "/" },
    { name: m.breadcrumbs.shop, href: SHOP_PATH },
    ...product.trail.map((c) => ({ name: c.name, href: categoryHref(c.path) })),
  ];

  return (
    <Container className="flex flex-col gap-10 py-8 sm:py-12" data-page="product">
      <JsonLdScript
        data={[
          breadcrumbList(appUrl, [
            ...trail,
            { name: product.title, href: productHref(product.slug) },
          ]),
          productLd({
            base: appUrl,
            href: productHref(product.slug),
            name: product.title,
            description: product.subtitle || excerpt(product.descriptionHtml),
            images: product.gallery.map((g) => g.large.src),
            brand: product.brand?.name ?? null,
            currency: format.currency,
            variants: product.variants.map((v) => ({
              sku: v.sku,
              ean: v.ean,
              amount: v.price.amount,
              availability: v.availability,
              priceValidUntil: v.priceValidUntil,
            })),
            rating: reviewsRead
              ? {
                  averageTenths: reviewsRead.summary.averageTenths,
                  count: reviewsRead.summary.count,
                }
              : null,
            reviews: reviewsRead?.ld.reviews ?? [],
            returnPolicy: product.isDigital
              ? null
              : { country: regional.defaultCountry, days: returns.windowDays },
          }),
        ]}
      />
      {analytics?.event ? <AnalyticsEvent event={analytics.event} known={analytics.known} /> : null}
      <Breadcrumbs
        items={[
          { name: m.breadcrumbs.home, href: "/" },
          { name: m.breadcrumbs.shop, href: SHOP_PATH },
          ...product.trail.map((c) => ({ name: c.name, href: categoryHref(c.path) })),
        ]}
        current={product.title}
      />

      <div className="grid gap-8 lg:grid-cols-12 lg:gap-14">
        <div className="lg:col-span-7">
          <ProductGallery
            items={product.gallery.map((g) => ({ thumb: g.thumb, large: g.large }))}
          />
        </div>
        {/* panoul de informații rămâne în ecran cât se derulează galeria și descrierea (doar pe calculator) */}
        <div className="flex flex-col gap-6 lg:sticky lg:top-24 lg:col-span-5 lg:self-start">
          <header className="flex flex-col gap-2">
            {product.brand ? (
              <p className="text-sm font-medium text-ink-secondary">{product.brand.name}</p>
            ) : null}
            <h1 className={`heading-display text-balance ${productTitleSize(product.title)}`}>
              {product.title}
            </h1>
            {reviewData ? <ProductRatingLink data={reviewData} locale={format.locale} /> : null}
            {product.energyClass ? (
              <div className="mt-1 flex flex-wrap items-center gap-3">
                <EnergyLabel
                  energyClass={product.energyClass}
                  label={m.product.energy.label(product.energyClass)}
                  size="lg"
                />
                {product.eprelUrl ? (
                  <a
                    href={product.eprelUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm underline underline-offset-2 hover:no-underline"
                  >
                    {m.product.energy.eprel}
                  </a>
                ) : null}
              </div>
            ) : null}
            {product.subtitle ? (
              <p className="text-lede text-ink-secondary">{product.subtitle}</p>
            ) : null}
          </header>
          {defaultVariant ? (
            <PurchasePanel
              productTitle={product.title}
              vatNote={company.isVatPayer}
              wishlist={chrome.slots.wishlist === "active"}
              loyalty={loyaltyOn && !product.isGiftVoucher}
              privacyHref={chrome.privacyPolicyHref}
              {...(product.isGiftVoucher
                ? { giftVoucher: { messageMax: VOUCHER_MESSAGE_MAX } }
                : {})}
              options={product.options}
              defaultVariantId={defaultVariant.id}
              contact={{
                phone: chrome.company.phone,
                telHref: telHref(chrome.company.phone),
                email: chrome.company.email,
              }}
              variants={product.variants.map((v) => ({
                id: v.id,
                sku: v.sku,
                label: v.label,
                optionValues: v.optionValues,
                priceText: formatPrice(v.price.amount, format),
                priceSuffix: priceSuffix(v.sale),
                stepTicks: v.sale.stepTicks,
                minSteps: v.sale.minSteps ?? 1,
                unitSymbol: v.sale.unitSymbol,
                stepLabel: v.sale.stepLabel,
                compareAtText: v.price.compareAt ? formatPrice(v.price.compareAt, format) : null,
                ...(v.price.priorLowest !== undefined
                  ? {
                      priorPriceText: m.product.lowestPrice(
                        formatPrice(v.price.priorLowest, format),
                      ),
                    }
                  : {}),
                // eticheta vine din locul comun (Faza 14c): produsul digital e «Disponibil» sau «Indisponibil», fără stoc și termen
                availabilityLabel: availabilityText(v.availability).label,
                availabilityDetail: availabilityText(v.availability).detail,
                tone: availabilityText(v.availability).tone,
                digital: product.isDigital,
                purchasable: v.availability.purchasable,
                warrantyText:
                  v.warrantyMonths !== null ? m.product.warranty(v.warrantyMonths) : null,
                partNumber: v.manufacturerPartNumber,
              }))}
            />
          ) : null}
          {/* garanția legală privește bunurile, nu conținutul digital și nu voucherul cadou */}
          {product.isDigital || product.isGiftVoucher ? null : <LegalGuaranteeNotice />}
        </div>
      </div>

      <ProductTabs tabs={tabs} />

      {reviewData ? (
        <ProductReviews
          data={reviewData}
          product={{ id: product.id, slug: product.slug }}
          storeName={chrome.storeName}
          locale={format.locale}
        />
      ) : null}

      {product.compatible.length > 0 ? (
        <section className="flex flex-col gap-6">
          <SectionHeading
            compact
            title={m.product.compatible.title}
            lede={m.product.compatible.lede}
          />
          <ProductGrid
            products={product.compatible}
            format={format}
            layout={chrome.cardLayout}
            label={m.product.compatible.title}
          />
        </section>
      ) : null}

      {product.related.length > 0 ? (
        <section className="flex flex-col gap-6">
          <SectionHeading compact title={m.product.related.title} lede={m.product.related.lede} />
          <ProductGrid
            products={product.related}
            format={format}
            layout={chrome.cardLayout}
            label={m.product.related.title}
          />
        </section>
      ) : null}
    </Container>
  );
}

/** «/ mp» la prețul pe unitate, «/ sac de 25 kg» la prețul pe pas; nimic la bucăți (prețul e pe bucată). */
function priceSuffix(sale: PageSaleInfo): string | null {
  const p = m.product;
  const step = quantityFromTicks(BigInt(sale.stepTicks));
  if (sale.basis === "step" && BigInt(step) !== QUANTITY_FACTOR) {
    return p.perStep(sale.stepLabel, formatQuantity(step), sale.unitSymbol);
  }
  return sale.unitSymbol === "buc" ? null : p.perUnit(sale.unitSymbol);
}

type Gpsr = {
  manufacturerName: string | null;
  manufacturerContact: string | null;
  responsibleName: string | null;
  responsibleContact: string | null;
  safetyWarnings: string | null;
};

function hasGpsr(g: Gpsr): boolean {
  return Boolean(
    g.manufacturerName ||
    g.manufacturerContact ||
    g.responsibleName ||
    g.responsibleContact ||
    g.safetyWarnings,
  );
}

function Gpsr({ gpsr }: { gpsr: Gpsr }) {
  const g = m.product.gpsr;
  const party = (title: string, name: string | null, contact: string | null) =>
    name || contact ? (
      <div>
        <h3 className="font-semibold">{title}</h3>
        {name ? <p>{name}</p> : null}
        {contact ? <p className="whitespace-pre-line text-ink-secondary">{contact}</p> : null}
      </div>
    ) : null;
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {party(g.manufacturer, gpsr.manufacturerName, gpsr.manufacturerContact)}
      {party(g.responsible, gpsr.responsibleName, gpsr.responsibleContact)}
      {gpsr.safetyWarnings ? (
        <div>
          <h3 className="font-semibold">{g.warnings}</h3>
          <p className="whitespace-pre-line">{gpsr.safetyWarnings}</p>
        </div>
      ) : null}
    </div>
  );
}
