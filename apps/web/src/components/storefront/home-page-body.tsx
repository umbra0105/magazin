import { loadEnv } from "@ecom/config";
import { Container } from "@ecom/ui";
import { BlockRenderer } from "@/components/blocks/block-renderer";
import { campaignView } from "@/components/storefront/campaign-slot";
import { JsonLdScript } from "@/components/storefront/json-ld";
import type { PageView } from "@/lib/cms";
import { blockPageContext } from "@/lib/block-page-context";
import { getSettings } from "@/lib/services";
import { localBusinessLd, organizationLd, websiteLd } from "@/lib/structured-data";
import { getStorefrontChrome } from "@/lib/storefront-chrome";

/**
 * Conținutul paginii de start (blocurile și datele structurate ale magazinului); același pentru «/» și pentru
 * previzualizarea ciornei.
 */
export async function homePageBody(home: PageView) {
  const chrome = await getStorefrontChrome();
  const context = await blockPageContext(home, chrome);
  const company = await getSettings().getGroup("company");
  const campaign = await campaignView("home-top");
  const appUrl = loadEnv().APP_URL;
  const origin = new URL(appUrl).origin;
  const logo = chrome.logoUrl?.startsWith("/")
    ? `${origin}${chrome.logoUrl}`
    : (chrome.logoUrl ?? null);

  // cu un kit, datele de contact se văd în subsol: firma locală apare doar din date completate
  const business = chrome.kit
    ? localBusinessLd({
        base: appUrl,
        name: chrome.storeName,
        legalName: company.legalName,
        logo,
        address: company.address,
        phone: company.phone,
        email: company.email,
      })
    : null;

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
          ...(business ? [business] : []),
        ]}
      />
      {campaign ? <Container className="pt-6 sm:pt-8">{campaign}</Container> : null}
      <BlockRenderer
        blocks={home.blocks}
        context={context}
        heading={chrome.storeName}
        hideHeading
      />
    </>
  );
}
