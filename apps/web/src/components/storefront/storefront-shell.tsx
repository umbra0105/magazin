import type { ReactNode } from "react";
import { getMessages } from "@/messages";
import type { StorefrontChrome } from "@/lib/storefront-chrome";
import { telHref } from "@/lib/storefront-chrome-rules";
import { AnnouncementSlot } from "./announcement-slot";
import { CheckoutHeader } from "./checkout-header";
import { ConsentBanner } from "./consent-banner";
import { AnalyticsBridge } from "./analytics/analytics-bridge";
import { ConsentGate } from "./consent-gate";
import { KitDock } from "./kit/kit-dock";
import { KitFooter } from "./kit/kit-footer";
import { KitHeader } from "./kit/kit-header";
import { NewsletterForm } from "./newsletter/newsletter-form";
import { StoreFooter } from "./store-footer";
import { StoreHeader } from "./store-header";

const m = getMessages().storefront;

/**
 * Carcasa paginilor vitrinei: suprafața `storefront` (tokenii din `storefront-tokens.css`, culorile din `Branding`), legătura
 * «Sari la conținut» (prima oprire la tabulator), header, conținutul (`main`, ținta legăturii) și footer. Nu conține `h1`.
 */
export function StorefrontShell({
  chrome,
  year,
  children,
  minimal = false,
  backToCart = true,
  consent = true,
}: {
  chrome: StorefrontChrome;
  year: number;
  children: ReactNode;
  /** Checkout «curat»: fără anunț, meniu și subsol; doar logo, indicator de securitate și legătura la coș. */
  minimal?: boolean;
  /** Doar cu `minimal`: legătura «Înapoi la coș» (pagina ofertei o scoate: clientul nu are coș). */
  backToCart?: boolean;
  /** `false` în previzualizarea ciornei: bannerul de cookie-uri (și ce încarcă el) nu se pune. */
  consent?: boolean;
}) {
  return (
    <div
      data-surface="storefront"
      data-container={chrome.container}
      data-header={chrome.headerVariant}
      data-card-layout={chrome.cardLayout}
      {...(chrome.kit ? { "data-kit": chrome.kit.id } : {})}
      className="flex min-h-dvh flex-col bg-surface-page text-ink"
    >
      <a
        href="#continut"
        className="sr-only z-50 rounded-button bg-surface-page px-5 py-3 font-semibold text-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:ring-2 focus:ring-brand"
      >
        {m.skipToContent}
      </a>
      {minimal ? null : <AnnouncementSlot announcement={chrome.announcement} />}
      {minimal ? (
        <CheckoutHeader
          storeName={chrome.storeName}
          logoUrl={chrome.logoUrl}
          backToCart={backToCart}
        />
      ) : chrome.kit ? (
        <KitHeader chrome={chrome} />
      ) : (
        <StoreHeader
          variant={chrome.headerVariant}
          storeName={chrome.storeName}
          logoUrl={chrome.logoUrl}
          menu={chrome.menu}
          extraLinks={chrome.menus["header-extra"]}
          phone={chrome.company.phone}
          slots={chrome.slots}
        />
      )}
      <main id="continut" className="flex-1">
        {children}
      </main>
      {minimal ? null : chrome.kit ? (
        <KitFooter
          chrome={chrome}
          year={year}
          newsletter={chrome.newsletter ? <NewsletterForm /> : null}
        />
      ) : (
        <StoreFooter
          storeName={chrome.storeName}
          tagline={chrome.tagline}
          menu={chrome.menu}
          company={chrome.company}
          legal={chrome.legal}
          infoLinks={chrome.menus["footer-info"]}
          legalLinks={chrome.menus["footer-legal"]}
          year={year}
          variant={chrome.footerVariant}
          newsletter={chrome.newsletter ? <NewsletterForm /> : null}
        />
      )}
      {chrome.kit && !minimal ? (
        <KitDock
          tel={telHref(chrome.company.phone)}
          quoteHref={chrome.kit.quoteHref}
          quoteLabel={chrome.kit.quoteLabel}
        />
      ) : null}
      {consent ? (
        <>
          <ConsentBanner policyHref={chrome.cookiePolicyHref} />
          <ConsentGate scripts={chrome.thirdPartyScripts} />
          {chrome.analytics ? <AnalyticsBridge currency={chrome.analytics.currency} /> : null}
        </>
      ) : null}
    </div>
  );
}
