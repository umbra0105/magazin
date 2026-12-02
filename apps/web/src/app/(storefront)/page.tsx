import type { Metadata } from "next";
import { loadEnv } from "@ecom/config";
import { applyTextTokens } from "@ecom/core";
import { BlockRenderer } from "@/components/blocks/block-renderer";
import { JsonLdScript } from "@/components/storefront/json-ld";
import { getHomePage } from "@/lib/cms";
import { getSettings } from "@/lib/services";
import { organizationLd, websiteLd } from "@/lib/structured-data";
import { getStorefrontFormat } from "@/lib/storefront-catalog";
import { getStorefrontChrome } from "@/lib/storefront-chrome";

// Pagina de start e statică și regenerată (ISR): cadrul, conținutul și catalogul vin din cache cu etichete, invalidate la schimbări.
// valoare literală (Next o citește static); aceeași cu CATALOG_REVALIDATE_SECONDS din lib/storefront-catalog
export const revalidate = 60;

export async function generateMetadata(): Promise<Metadata> {
  const [{ storeName, tagline }, home] = await Promise.all([getStorefrontChrome(), getHomePage()]);
  const values = { storeName, tagline };
  const title = home.seoTitle ? applyTextTokens(home.seoTitle, values) : "";
  const description = home.seoDescription ? applyTextTokens(home.seoDescription, values) : tagline;
  return {
    title: { absolute: title || (tagline ? `${storeName} - ${tagline}` : storeName) },
    description: description || undefined,
    alternates: { canonical: "/" },
    ...(home.noindex ? { robots: { index: false, follow: true } } : {}),
  };
}

/** Pagina de start: pagina «home» publicată din admin (blocuri), cu datele structurate ale magazinului. */
export default async function HomePage() {
  const [chrome, format, home] = await Promise.all([
    getStorefrontChrome(),
    getStorefrontFormat(),
    getHomePage(),
  ]);
  const company = await getSettings().getGroup("company");
  const appUrl = loadEnv().APP_URL;
  const origin = new URL(appUrl).origin;
  const logo = chrome.logoUrl?.startsWith("/")
    ? `${origin}${chrome.logoUrl}`
    : (chrome.logoUrl ?? null);

  return (
    <>
      <JsonLdScript
        data={[
          organizationLd({
            base: appUrl,
            name: chrome.storeName,
            legalName: company.legalName,
            logo,
            address: company.address,
            phone: company.phone,
            email: company.email,
          }),
          websiteLd(appUrl, chrome.storeName),
        ]}
      />
      <BlockRenderer
        blocks={home.blocks}
        context={{ chrome, cardLayout: chrome.cardLayout, format, images: home.images }}
        heading={chrome.storeName}
        hideHeading
      />
    </>
  );
}
