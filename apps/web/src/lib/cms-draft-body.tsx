import { HOME_PAGE_KEY, listPreviewWorks, type PageEditorData } from "@ecom/core";
import { getDb } from "@ecom/db";
import { Container } from "@ecom/ui";
import type { BlockContext } from "@/components/blocks/block-context";
import { ContactPanel } from "@/components/storefront/contact/contact-panel";
import { contentPageBody } from "@/components/storefront/content-page-body";
import { homePageBody } from "@/components/storefront/home-page-body";
import { WorkListing } from "@/components/storefront/portfolio/work-listing";
import { draftPageView } from "./cms-preview";
import { getStorage } from "./media";
import { portfolioEnabled } from "./portfolio";
import type { StorefrontChrome } from "./storefront-chrome";

/**
 * Conținutul unei pagini din CIORNĂ, compus ca în vitrină (și paginile «Lucrări» și «Contact», cu lucrările-ciornă marcate).
 * Același pentru previzualizare și pentru editorul de pe pagină, care cere în plus marcajele de editare (`edit`).
 */
export async function draftPageBody(
  page: PageEditorData,
  chrome: StorefrontChrome,
  preview: NonNullable<BlockContext["preview"]>,
  edit?: BlockContext["edit"],
) {
  const view = await draftPageView(page);
  if (page.key === HOME_PAGE_KEY) return homePageBody(view, preview, edit);
  const content =
    page.placement === "contact" ? (
      <Container className="py-8 sm:py-12">
        <ContactPanel />
      </Container>
    ) : page.placement === "works" && (await portfolioEnabled()) ? (
      <Container className="flex flex-col gap-8 py-8 sm:py-12">
        <WorkListing
          types={[]}
          current=""
          works={await listPreviewWorks(getDb(), getStorage(), preview.subject)}
          theme={chrome.theme}
        />
      </Container>
    ) : undefined;
  return contentPageBody(view, {
    preview,
    placement: page.placement,
    ...(content && { content }),
    ...(edit && { edit }),
  });
}
