import { describe, expect, it } from "vitest";
import type { PageListItem } from "@ecom/core";
import { EDITOR_LIST_OTHER, editorTarget } from "./editor-target";

const page = (over: Partial<PageListItem>): PageListItem => ({
  id: "x",
  key: null,
  title: "Pagina",
  slug: null,
  status: "published",
  publishedSlug: null,
  hasUnpublishedChanges: false,
  updatedAt: new Date("2030-01-01T00:00:00Z"),
  placement: null,
  ...over,
});

const pages = [
  page({ id: "start", key: "home" }),
  page({ id: "despre", slug: "despre" }),
  page({ id: "contact", slug: "contact-pagina", placement: "contact" }),
  page({ id: "lucrari", slug: "lucrarile", placement: "works" }),
];

const from = (path: string) => editorTarget(`https://magazin.test${path}`, pages);

describe("«Editează pagina» din magazin", () => {
  it("duce la pagina care se vede la adresa de pe care s-a venit", () => {
    expect(from("/")).toBe("/admin/editor/start");
    expect(from("/despre")).toBe("/admin/editor/despre");
    expect(from("/despre/?utm=1")).toBe("/admin/editor/despre");
    expect(from("/contact")).toBe("/admin/editor/contact");
    expect(from("/lucrari")).toBe("/admin/editor/lucrari");
  });

  it("o pagină cu loc nu se deschide de la adresa ei de ciornă", () => {
    expect(from("/contact-pagina")).toBe(EDITOR_LIST_OTHER);
  });

  it("pe fișa unui produs duce la produs; restul paginilor duc la listă, cu lămurire", () => {
    expect(from("/produs/pompa-9")).toBe("/admin/editor/produs/pompa-9");
    expect(from("/produs/..%2Fsetari")).toBe(EDITOR_LIST_OTHER);
    expect(from("/cos")).toBe(EDITOR_LIST_OTHER);
  });

  it("fără Referer sau cu unul stricat duce la listă; originea străină nu contează", () => {
    expect(editorTarget(null, pages)).toBe("/admin/editor");
    expect(editorTarget("nu e adresă", pages)).toBe("/admin/editor");
    expect(editorTarget("https://alt.test/despre", pages)).toBe("/admin/editor/despre");
  });
});
