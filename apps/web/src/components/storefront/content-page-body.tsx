import { applyTextTokens } from "@ecom/core";
import { BlockRenderer } from "@/components/blocks/block-renderer";
import type { PageView } from "@/lib/cms";
import { getStorefrontFormat } from "@/lib/storefront-catalog";
import { getStorefrontChrome } from "@/lib/storefront-chrome";

/** Conținutul unei pagini din admin; același pentru adresa publică și pentru previzualizarea ciornei. */
export async function contentPageBody(page: PageView) {
  const [chrome, format] = await Promise.all([getStorefrontChrome(), getStorefrontFormat()]);
  return (
    <BlockRenderer
      blocks={page.blocks}
      context={{ chrome, cardLayout: chrome.cardLayout, format, images: page.images }}
      heading={applyTextTokens(page.title, chrome) || page.title}
    />
  );
}
