import { applyTextTokens, type Block, type PagePlacement } from "@ecom/core";
import type { ReactNode } from "react";
import type { BlockContext } from "@/components/blocks/block-context";
import { BlockRenderer } from "@/components/blocks/block-renderer";
import type { PageView } from "@/lib/cms";
import { getStorefrontFormat } from "@/lib/storefront-catalog";
import { getStorefrontChrome } from "@/lib/storefront-chrome";

export interface ContentPageOptions {
  /** Doar în previzualizare. */
  preview?: BlockContext["preview"];
  /** Pagina îmbracă o pagină a magazinului (lucrări, contact), al cărei conținut e `content`. */
  placement?: PagePlacement | null;
  content?: ReactNode;
  initialMessage?: string;
  /** Doar în editorul de pe pagină. */
  edit?: BlockContext["edit"];
}

/**
 * Blocurile paginii, cu locul conținutului propriu garantat: dacă nimeni nu l-a pus (sau l-a ascuns), apare la sfârșit,
 * ca lista de lucrări și formularul de contact să nu poată dispărea. La contact, un bloc cu formular îl înlocuiește.
 */
export function placedBlocks(
  blocks: readonly Block[],
  placement: PagePlacement | null | undefined,
): Block[] {
  if (!placement) return [...blocks];
  const covered = blocks.some(
    (block) =>
      block.type === "pageContent" || (placement === "contact" && block.type === "contactForm"),
  );
  return covered ? [...blocks] : [...blocks, { id: "page-content", type: "pageContent", data: {} }];
}

/** Conținutul unei pagini din admin; același pentru adresa publică și pentru previzualizarea ciornei. */
export async function contentPageBody(
  page: PageView,
  { preview, placement, content, initialMessage, edit }: ContentPageOptions = {},
) {
  const [chrome, format] = await Promise.all([getStorefrontChrome(), getStorefrontFormat()]);
  const title = applyTextTokens(page.title, chrome) || page.title;
  return (
    <BlockRenderer
      blocks={placedBlocks(page.blocks, placement)}
      context={{
        chrome,
        theme: chrome.theme,
        cardLayout: chrome.cardLayout,
        format,
        images: page.images,
        trail: title,
        ...(content !== undefined && { content }),
        ...(initialMessage && { initialMessage }),
        ...(preview && { preview }),
        ...(edit && { edit }),
      }}
      heading={title}
    />
  );
}
