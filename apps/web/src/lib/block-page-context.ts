import { blockAnchors, type BlockType } from "@ecom/core";
import type { BlockContext } from "@/components/blocks/block-context";
import { getPublishedSlugs, type PageView } from "@/lib/cms";
import { getSettings } from "@/lib/services";
import { getStorefrontFormat } from "@/lib/storefront-catalog";
import type { StorefrontChrome } from "@/lib/storefront-chrome";
import { getMessages } from "@/messages";

/** Secțiunile de prezentare: doar ele au nevoie de paginile publicate și de textul acordului. */
const SHOWCASE: ReadonlySet<BlockType> = new Set<BlockType>([
  "slideshowHero",
  "serviceRing",
  "beforeAfter",
  "gallery",
  "featureBand",
  "processSteps",
  "quoteForm",
]);

/** Ce primesc blocurile unei pagini. Paginile fără secțiuni de prezentare nu citesc nimic în plus. */
export async function blockPageContext(
  page: PageView,
  chrome: StorefrontChrome,
): Promise<BlockContext> {
  const format = await getStorefrontFormat();
  const context: BlockContext = {
    chrome,
    cardLayout: chrome.cardLayout,
    format,
    images: page.images,
    ...(chrome.kit && { kit: true }),
  };
  if (!page.blocks.some((block) => SHOWCASE.has(block.type))) return context;
  context.publishedSlugs = await getPublishedSlugs();
  // pe pagina de start (și în previzualizarea ciornei) contează secțiunile ei, pe celelalte cele publicate
  const sections = page.slug === null ? blockAnchors(page.blocks).values() : chrome.kit?.anchors;
  if (sections) context.sections = new Set(sections);
  if (page.blocks.some((block) => block.type === "quoteForm")) {
    const settings = getSettings();
    const [general, company, contact] = await Promise.all([
      settings.getGroup("general"),
      settings.getGroup("company"),
      settings.getGroup("contact"),
    ]);
    const operator = company.legalName.trim() || general.storeName;
    context.offer = {
      consentText: getMessages().storefront.contact.consent(operator, contact.retentionDays),
      privacyHref: chrome.privacyPolicyHref,
    };
  }
  return context;
}
