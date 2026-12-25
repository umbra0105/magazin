import { applyTextTokens } from "@ecom/core";
import { BlockRenderer } from "@/components/blocks/block-renderer";
import type { PageView } from "@/lib/cms";
import { blockPageContext } from "@/lib/block-page-context";
import { getStorefrontChrome } from "@/lib/storefront-chrome";

/** Conținutul unei pagini din admin; același pentru adresa publică și pentru previzualizarea ciornei. */
export async function contentPageBody(page: PageView) {
  const chrome = await getStorefrontChrome();
  const context = await blockPageContext(page, chrome);
  return (
    <BlockRenderer
      blocks={page.blocks}
      context={context}
      heading={applyTextTokens(page.title, chrome) || page.title}
    />
  );
}
