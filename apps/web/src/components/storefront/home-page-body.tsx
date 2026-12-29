import { loadEnv } from "@ecom/config";
import { Container } from "@ecom/ui";
import type { BlockContext } from "@/components/blocks/block-context";
import { BlockRenderer } from "@/components/blocks/block-renderer";
import { campaignView } from "@/components/storefront/campaign-slot";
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
export async function homePageBody(
  home: PageView,
  /** Doar în previzualizare. */
  preview?: BlockContext["preview"],
  /** Doar în editorul de pe pagină. */
  edit?: BlockContext["edit"],
) {
  const [chrome, format] = await Promise.all([getStorefrontChrome(), getStorefrontFormat()]);
  const company = await getSettings().getGroup("company");
  const campaign = await campaignView("home-top");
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
      {campaign ? <Container className="pt-6 sm:pt-8">{campaign}</Container> : null}
      <BlockRenderer
        blocks={home.blocks}
        context={{
          chrome,
          theme: chrome.theme,
          cardLayout: chrome.cardLayout,
          format,
          images: home.images,
          ...(preview && { preview }),
          ...(edit && { edit }),
        }}
        heading={chrome.storeName}
        hideHeading
      />
    </>
  );
}
