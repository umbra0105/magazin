import { loadEnv } from "@ecom/config";
import { BlockRenderer } from "@/components/blocks/block-renderer";
import { JsonLdScript } from "@/components/storefront/json-ld";
import type { PageView } from "@/lib/cms";
import { getSettings } from "@/lib/services";
import { organizationLd, websiteLd } from "@/lib/structured-data";
import { getStorefrontFormat } from "@/lib/storefront-catalog";
import { getStorefrontChrome } from "@/lib/storefront-chrome";

/**
 * Conținutul paginii de start (blocurile și datele structurate ale magazinului); același pentru «/» și pentru
 * previzualizarea ciornei.
 */
export async function homePageBody(home: PageView) {
  const [chrome, format] = await Promise.all([getStorefrontChrome(), getStorefrontFormat()]);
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
