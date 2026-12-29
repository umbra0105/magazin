import { HOME_PAGE_KEY, PLACEMENT_PATHS, type PageListItem } from "@ecom/core";

/** Lista paginilor, cu lămurirea că adresa de pe care s-a venit nu e o pagină din blocuri. */
export const EDITOR_LIST_OTHER = "/admin/editor?alta=1";

const PRODUCT_PREFIX = "/produs/";

/**
 * Unde duce «Editează pagina» de pe o adresă a magazinului: la editorul paginii care se vede acolo, la produsul de pe fișa
 * lui sau, pentru restul (coș, categorii, pagini legale), la listă. `referer` e antetul primit: se folosește DOAR calea.
 */
export function editorTarget(referer: string | null, pages: readonly PageListItem[]): string {
  const path = pathOf(referer);
  if (path === null) return "/admin/editor";
  if (path.startsWith(PRODUCT_PREFIX)) {
    const slug = path.slice(PRODUCT_PREFIX.length);
    return /^[a-z0-9-]+$/.test(slug) ? `/admin/editor/produs/${slug}` : EDITOR_LIST_OTHER;
  }
  const page = pages.find((one) => {
    if (one.placement) return PLACEMENT_PATHS[one.placement] === path;
    return path === "/" ? one.key === HOME_PAGE_KEY : `/${one.slug}` === path;
  });
  return page ? `/admin/editor/${page.id}` : EDITOR_LIST_OTHER;
}

function pathOf(referer: string | null): string | null {
  if (!referer) return null;
  try {
    const path = new URL(referer).pathname;
    return path.length > 1 ? path.replace(/\/+$/, "") : path;
  } catch {
    return null;
  }
}
