import type { Metadata } from "next";
import Link from "@/components/store-link";
import { redirect } from "next/navigation";
import { consentSnapshot, readCheckoutConsent, readDigitalSettings } from "@ecom/core";
import { getDb } from "@ecom/db";
import { Container, storeButtonVariants } from "@ecom/ui";
import { AnalyticsEvent } from "@/components/storefront/analytics/analytics-event";
import { CheckoutFlow } from "@/components/storefront/checkout/checkout-flow";
import { VerifyEmailNotice } from "@/components/storefront/checkout/verify-email-notice";
import { getCustomer } from "@/lib/account";
import { cartEventFor } from "@/lib/analytics-events";
import { getCartService, resolveCartOwner } from "@/lib/cart";
import { toCartDto } from "@/lib/cart-dto";
import {
  getCheckoutService,
  getGeoService,
  readBankDetails,
  transferDeadlineText,
} from "@/lib/checkout";
import { pointsNote } from "@/lib/checkout-dto";
import { offerNewsletterAtCheckout } from "@/lib/newsletter";
import { getFeatureFlags, getSettings } from "@/lib/services";
import { getStorefrontFormat } from "@/lib/storefront-catalog";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { CONTACT_PATH } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";

const m = getMessages().storefront.checkout;

export function generateMetadata(): Metadata {
  return {
    title: m.title,
    robots: { index: false, follow: false },
  };
}

// Citește cookie-ul coșului: pagina e dinamică.
export const dynamic = "force-dynamic";

/**
 * Pagina `/checkout` (Faza 9): o singură pagină, cu pași accordion (docs/03 §2), pentru oaspete (produse fizice) sau pentru un cont
 * verificat (produse digitale, Faza 14c: oaspetele e trimis la autentificare, cu întoarcere aici și coșul păstrat). Un coș gol sau cu probleme nu ajunge la formular: omul e trimis înapoi în coș, cu explicație. Totul se recalculează
 * pe server la fiecare pas și la plasare; aici se încarcă doar datele de pornire (coșul, județele, textele din setări).
 */
export default async function CheckoutPage() {
  const [{ owner }, format, customer] = await Promise.all([
    resolveCartOwner(),
    getStorefrontFormat(),
    getCustomer(),
  ]);
  const view = await getCartService().view(owner);
  const cart = toCartDto(view, format);

  if (view.lines.length === 0 || !view.canCheckout) {
    return (
      <Container className="flex flex-col items-start gap-4 py-12">
        <h1 className="heading-display text-3xl sm:text-4xl">
          {view.lines.length === 0 ? m.emptyTitle : m.title}
        </h1>
        <p className="max-w-prose text-ink-secondary" data-checkout-blocked>
          {view.lines.length === 0 ? m.emptyLede : m.blocked}
        </p>
        <Link href="/cos" className={storeButtonVariants({ variant: "primary" })}>
          {m.backToCart}
        </Link>
      </Container>
    );
  }

  // produsele digitale se comandă doar cu un cont verificat: oaspetele merge la autentificare (coșul se îmbină la intrare)
  const hasDigital = view.lines.some((line) => line.isDigital === true);
  const digitalOnly = hasDigital && view.lines.every((line) => line.isDigital === true);
  if (hasDigital && !customer) redirect(`/autentificare?next=${encodeURIComponent("/checkout")}`);
  if (hasDigital && customer && !customer.user.emailVerified) {
    return (
      <Container className="flex flex-col gap-4 py-12">
        <h1 className="heading-display text-3xl sm:text-4xl">
          {getMessages().digital.checkout.verifyTitle}
        </h1>
        <VerifyEmailNotice email={customer.user.email} />
      </Container>
    );
  }
  // voucherele cadou au bifa lor; cea a conținutului digital se cere doar pentru celelalte produse digitale
  const hasGift = view.lines.some((line) => line.isGiftVoucher === true);
  const giftOnly = hasGift && view.lines.every((line) => line.isGiftVoucher === true);
  const hasOtherDigital = view.lines.some(
    (line) => line.isDigital === true && line.isGiftVoucher !== true,
  );
  const digitalConsent = hasOtherDigital
    ? consentSnapshot((await readDigitalSettings(getDb())).consentText)
    : null;

  const [
    counties,
    bank,
    transferDeadline,
    shipping,
    initial,
    consent,
    newsletterOffer,
    chrome,
    installationOn,
  ] = await Promise.all([
    getGeoService().counties(),
    readBankDetails(),
    transferDeadlineText(),
    getSettings().getGroup("shipping"),
    // punctele de primit apar din prima clipă în sumar; le calculează nucleul, la fiecare cerere (pagina nu se pune în cache)
    getCheckoutService().preview({ owner, destination: null }),
    // acordul valabil acum, din bază (Faza 16d); plasarea îl verifică din nou
    readCheckoutConsent(getDb()),
    // bifa de newsletter: doar cu funcția pornită, și doar cine nu e deja abonat
    offerNewsletterAtCheckout(customer?.user.id ?? null),
    getStorefrontChrome(),
    getFeatureFlags().isEnabled("installationRequests"),
  ]);
  // măsurare (Faza 17d): doar cu Analytics pornit; valorile vin din motorul de prețuri, fără preț de grup
  const analytics = chrome.analytics
    ? cartEventFor("begin_checkout", view, chrome.analytics.currency)
    : null;

  return (
    <Container className="flex flex-col gap-8 py-8 sm:py-12">
      {analytics ? <AnalyticsEvent event={analytics} /> : null}
      <h1 className="heading-display text-3xl sm:text-4xl">{m.title}</h1>
      <CheckoutFlow
        counties={counties.map((county) => ({ code: county.code, label: county.name }))}
        cart={cart}
        consent={{
          text: consent.text,
          version: consent.version,
          versioned: consent.pages !== null,
        }}
        bank={bank}
        transferDeadline={transferDeadline}
        groundNotice={shipping.groundLevelNotice}
        contactHref={CONTACT_PATH}
        digital={{ present: hasDigital, only: digitalOnly }}
        digitalConsent={digitalConsent}
        account={
          customer ? { email: customer.user.email, verified: customer.user.emailVerified } : null
        }
        initialPointsNote={pointsNote(initial.loyalty)}
        newsletterOffer={newsletterOffer}
        installationOffer={installationOn && !digitalOnly}
        giftVoucher={
          initial.giftVoucher ? { consent: initial.giftVoucher.consent, only: giftOnly } : null
        }
      />
    </Container>
  );
}
