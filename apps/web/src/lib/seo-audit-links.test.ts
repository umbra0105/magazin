import { describe, expect, it } from "vitest";
import { AUDIT_ENTITY_KINDS } from "@ecom/core";
import { auditEditorHref } from "./seo-audit-links";

/** Faza 17d: legătura din raportul «Audit SEO» către editorul entității; identificatorul se codifică, adresa rămâne în administrare. */
describe("auditEditorHref", () => {
  it.each([
    ["product", "p1", "/admin/produse/p1"],
    ["category", "c1", "/admin/produse/categorii"],
    ["page", "g1", "/admin/continut/pagini/g1"],
    ["post", "b1", "/admin/continut/blog/b1"],
    ["banner", "n1", "/admin/continut/bannere/n1"],
    ["faq", "f1", "/admin/continut/intrebari-frecvente/f1"],
    ["menuItem", "m1", "/admin/continut/meniuri"],
  ] as const)("%s → %s", (kind, id, href) => {
    expect(auditEditorHref(kind, id)).toBe(href);
  });

  it("fiecare fel de entitate are legătură, mereu în administrare", () => {
    for (const kind of AUDIT_ENTITY_KINDS) {
      expect(auditEditorHref(kind, "x").startsWith("/admin/")).toBe(true);
    }
  });

  it("un identificator ciudat nu iese din adresă", () => {
    expect(auditEditorHref("product", "a/../b?x=1")).toBe("/admin/produse/a%2F..%2Fb%3Fx%3D1");
  });
});
