import type { Metadata } from "next";
import { redeemHint } from "@ecom/core";
import { getDb } from "@ecom/db";
import { pluralRo } from "@ecom/shared";
import { Container, SectionHeading } from "@ecom/ui";
import { AnalyticsEvent } from "@/components/storefront/analytics/analytics-event";
import { CartPanel } from "@/components/storefront/cart/cart-panel";
import { ProductGrid } from "@/components/storefront/catalog/product-grid";
import { cartEventFor } from "@/lib/analytics-events";
import { getCartService, resolveCartOwner } from "@/lib/cart";
import { formatStoreMoney } from "@/lib/money-input";
import {
  getCatalogReader,
  getStorefrontFormat,
  listProductsCached,
} from "@/lib/storefront-catalog";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { getMessages } from "@/messages";
import { UntilActive } from "@/components/until-active";

const m = getMessages().storefront.cart;

/** Coșul e pagină privată: nu se indexează (și `robots.txt` o interzice, docs/19 §1). */
export function generateMetadata(): Metadata {
  return {
    title: m.title,
    robots: { index: false, follow: false },
  };
}

// Citește cookie-ul coșului: pagina e dinamică, iar cadrul (header, footer) rămâne din cache.
export const dynamic = "force-dynamic";

const SUGGESTIONS = 4;

/**
 * Pagina `/cos` (Faza 8; anunțurile `aria-live` vin din regiunea unică a header-ului): conținutul e `CartPanel` (același ca în sertar), încărcat de la server la fiecare afișare, cu prețurile și
 * stocul recalculate. Sub el: cross-sell din relațiile «crosssell» ale produselor din coș (doar produse vandabile) sau, la coș
 * gol, produse recomandate. Finalizarea comenzii e dezactivată până în Faza 9.
 */
export default async function CartPage() {
  const [chrome, format, { owner }] = await Promise.all([
    getStorefrontChrome(),
    getStorefrontFormat(),
    resolveCartOwner(),
  ]);
  const cart = getCartService();
  const hasLines = (await cart.lineCount(owner)) > 0;
  // măsurare (Faza 17d): doar cu Analytics pornit; valorile vin din motorul de prețuri, fără preț de grup
  const analytics =
    hasLines && chrome.analytics
      ? cartEventFor("view_cart", await cart.view(owner), chrome.analytics.currency)
      : null;
  const points =
    hasLines && owner.kind === "user" ? await redeemHint(getDb(), owner.userId, new Date()) : null;
  const suggested = hasLines
    ? await getCatalogReader().listedByIds(
        await cart.crossSellProductIds(owner, SUGGESTIONS),
        format,
      )
    : (await listProductsCached({}, "recommended", 0, SUGGESTIONS, format)).items;

  return (
    <Container className="flex flex-col gap-10 py-8 sm:py-12" data-page="cart">
      {analytics ? <AnalyticsEvent event={analytics} /> : null}
      <h1 className="heading-display text-4xl sm:text-5xl">{m.title}</h1>
      {points ? (
        <p className="rounded-card bg-card p-4 font-medium" data-cart-points>
          {getMessages().storefront.checkout.loyalty.cartHint(
            pluralRo(points.points, "punct", "puncte", "de puncte"),
            formatStoreMoney(points.valueMinor, format.currency, format.locale),
          )}
        </p>
      ) : null}
      {/* liniile sosesc după hidratare: locul lor e ținut de la început, ca subsolul și sugestiile să nu sară (CLS) */}
      <div className="min-h-screen lg:min-h-[60vh]" data-cart-page-slot>
        <CartPanel variant="page" />
      </div>
      {suggested.length > 0 ? (
        <section className="flex flex-col gap-6">
          <SectionHeading compact title={m.suggestionsTitle} />
          <UntilActive>
            <ProductGrid
              products={suggested}
              format={format}
              layout={chrome.cardLayout}
              label={m.suggestionsTitle}
            />
          </UntilActive>
        </section>
      ) : null}
    </Container>
  );
}
