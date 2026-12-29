import type { BlockStyle } from "@ecom/core";

/** Atributele de aspect puse pe învelișul unei secțiuni; goale = niciun înveliș, HTML-ul rămâne cel dintotdeauna. */
export function lookAttributes(style: BlockStyle | undefined): Record<string, string> {
  if (!style) return {};
  return {
    "data-look": "",
    ...(style.background && { "data-look-bg": style.background }),
    ...(style.align && { "data-look-align": style.align }),
    ...(style.photo && { "data-look-photo": style.photo }),
    ...(style.spaceTop && { "data-look-top": style.spaceTop }),
    ...(style.spaceBottom && { "data-look-bottom": style.spaceBottom }),
  };
}
