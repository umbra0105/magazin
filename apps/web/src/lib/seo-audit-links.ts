import type { AuditEntityKind } from "@ecom/core";

/** Legătura din «Audit SEO» către editorul entității. Categoriile și meniurile se editează în lista lor (nu au pagină pe id). */
export function auditEditorHref(kind: AuditEntityKind, id: string): string {
  const key = encodeURIComponent(id);
  switch (kind) {
    case "product":
      return `/admin/produse/${key}`;
    case "category":
      return "/admin/produse/categorii";
    case "page":
      return `/admin/continut/pagini/${key}`;
    case "post":
      return `/admin/continut/blog/${key}`;
    case "banner":
      return `/admin/continut/bannere/${key}`;
    case "faq":
      return `/admin/continut/intrebari-frecvente/${key}`;
    case "menuItem":
      return "/admin/continut/meniuri";
  }
}
