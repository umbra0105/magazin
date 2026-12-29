import type { ReactNode } from "react";
import { getMessages } from "@/messages";
import { THEME_FRAMES } from "@/themes/frames";
import type { StorefrontChrome } from "@/lib/storefront-chrome";
import { AnnouncementSlot } from "./announcement-slot";
import { CheckoutHeader } from "./checkout-header";
import { ConsentBanner } from "./consent-banner";
import { AnalyticsBridge } from "./analytics/analytics-bridge";
import { ConsentGate } from "./consent-gate";
import { NewsletterForm } from "./newsletter/newsletter-form";
import { StoreFooter } from "./store-footer";
import { StoreHeader } from "./store-header";
import { WithdrawalLink } from "./withdrawal/withdrawal-link";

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
  effects = true,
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
  /** `false` în editor: mișcările temei (apariția la derulare) ar ascunde ce tocmai se editează. */
  effects?: boolean;
}) {
  const frame = THEME_FRAMES[chrome.theme];
  // în editor nu pornesc nici bannerul de cookie-uri, nici mișcările
  const showConsent = consent && !chrome.preview;
  const animate = effects && !chrome.preview;
  return (
    <div
      data-surface="storefront"
      data-theme={chrome.theme}
      data-container={chrome.container}
      data-header={chrome.headerVariant}
      data-card-layout={chrome.cardLayout}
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
      ) : frame ? (
        frame.header(chrome)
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
      {/* checkout-ul și oferta n-au subsol, dar legătura de retragere rămâne pe toată vitrina */}
      {minimal ? (
        <div className="border-t border-line-subtle px-4 py-3 text-center text-sm">
          <WithdrawalLink className="inline-flex min-h-11 items-center rounded-sm underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand" />
        </div>
      ) : null}
      {minimal ? null : frame ? (
        frame.footer(chrome, year)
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
      {animate && !minimal && frame ? frame.extras() : null}
      {showConsent ? (
        <>
          <ConsentBanner policyHref={chrome.cookiePolicyHref} />
          <ConsentGate scripts={chrome.thirdPartyScripts} />
          {chrome.analytics ? <AnalyticsBridge currency={chrome.analytics.currency} /> : null}
        </>
      ) : null}
    </div>
  );
}
