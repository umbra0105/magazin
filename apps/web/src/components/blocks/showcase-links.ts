import { isReservedPageSlug } from "@ecom/core";
import { sectionHref } from "@/lib/section-links";
import type { BlockContext } from "./block-context";
import { blockButton } from "./block-text";

/** «/ceva» (un singur segment): ori o pagină a aplicației (adrese rezervate), ori una creată în admin. */
const PAGE_PATH = /^\/([a-z0-9-]+)(?:[?#].*)?$/;

/**
 * Butonul unei secțiuni de prezentare: o legătură spre o pagină creată în admin apare doar după ce pagina e publicată (până
 * atunci adresa ar da «pagină negăsită»). Restul adreselor trec prin aceeași verificare ca la celelalte blocuri.
 */
export function showcaseButton(label: string, href: string, context: BlockContext) {
  const slug = PAGE_PATH.exec(href)?.[1];
  if (slug && !isReservedPageSlug(slug) && context.publishedSlugs?.has(slug) !== true) return null;
  const target = sectionHref(href, context.sections);
  return target === null ? null : blockButton(label, target, context);
}
