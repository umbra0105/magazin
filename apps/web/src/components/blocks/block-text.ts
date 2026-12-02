import { applyTextTokens, isExternalHttps, isSafeLink } from "@ecom/core";
import type { EditorLink } from "@/components/storefront/menu-link";
import type { BlockContext } from "./block-context";

/** Un text scris în admin, cu `{magazin}` și `{slogan}` înlocuite; gol = lipsă. */
export function blockText(value: string, context: BlockContext): string | undefined {
  const text = applyTextTokens(value, context.chrome);
  return text === "" ? undefined : text;
}

/** Butonul unui bloc: are și text, și o adresă sigură (verificată din nou la afișare), altfel lipsește. */
export function blockButton(
  label: string,
  href: string,
  context: BlockContext,
): { label: string; link: EditorLink } | null {
  const text = blockText(label, context);
  if (!text || !isSafeLink(href)) return null;
  return { label: text, link: { href, external: isExternalHttps(href) } };
}
