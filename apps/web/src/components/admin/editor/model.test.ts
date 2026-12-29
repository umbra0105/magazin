import { describe, expect, it } from "vitest";
import {
  clickedView,
  copyBlock,
  insertAfter,
  isDirty,
  moveAt,
  newBlockId,
  withHidden,
} from "./model";
import type { EditorBlock } from "./types";

const block = (id: string, extra: Partial<EditorBlock> = {}): EditorBlock => ({
  id,
  type: "richText",
  data: { html: `<p>${id}</p>` },
  ...extra,
});

describe("operațiile pe secțiuni", () => {
  it("mută fără să iasă din listă și fără să schimbe lista primită", () => {
    const list = ["a", "b", "c"];
    expect(moveAt(list, 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveAt(list, 2, -1)).toEqual(["a", "c", "b"]);
    expect(moveAt(list, 0, -1)).toEqual(list);
    expect(moveAt(list, 2, 1)).toEqual(list);
    expect(list).toEqual(["a", "b", "c"]);
  });

  it("ascunde și arată fără să piardă restul; cheia dispare când e la vedere", () => {
    const hidden = withHidden(block("a", { style: { spaceTop: "large" } }), true);
    expect(hidden).toEqual({ ...block("a"), style: { spaceTop: "large" }, hidden: true });
    expect("hidden" in withHidden(hidden, false)).toBe(false);
  });

  it("copia are alt identificator și date separate", () => {
    const original = block("a", { style: { align: "center" } });
    const copy = copyBlock(original, newBlockId());
    expect(copy.id).not.toBe("a");
    expect(copy.data).toEqual(original.data);
    expect(copy.data).not.toBe(original.data);
    expect(copy.style).toEqual({ align: "center" });
  });

  it("adaugă după secțiunea aleasă sau la sfârșit", () => {
    const list = [block("a"), block("b")];
    expect(insertAfter(list, "a", block("n")).map((one) => one.id)).toEqual(["a", "n", "b"]);
    expect(insertAfter(list, null, block("n")).map((one) => one.id)).toEqual(["a", "b", "n"]);
    expect(insertAfter(list, "nu-exista", block("n")).map((one) => one.id)).toEqual([
      "a",
      "b",
      "n",
    ]);
  });

  it("identificatorii noi nu se repetă", () => {
    expect(new Set(Array.from({ length: 200 }, newBlockId)).size).toBe(200);
  });

  it("«nesalvat» înseamnă alt conținut sau alt aspect, nu doar altă ordine a cheilor", () => {
    const saved = block("a", { data: { title: "x", text: "y" } });
    expect(isDirty(saved, { data: { text: "y", title: "x" }, style: undefined })).toBe(false);
    expect(isDirty(saved, { data: { title: "x", text: "z" }, style: undefined })).toBe(true);
    expect(isDirty(saved, { data: saved.data, style: { spaceTop: "none" } })).toBe(true);
    expect(isDirty(saved, { data: saved.data, style: {} })).toBe(false);
  });
});

describe("ce se arată când apeși în pagină", () => {
  it("câmpurile elementului apăsat", () => {
    expect(clickedView({ fields: ["buttonLabel", "buttonHref"] })).toEqual({
      kind: "fields",
      names: ["buttonLabel", "buttonHref"],
    });
  });

  it("câmpurile unui element dintr-o listă", () => {
    expect(clickedView({ fields: ["items.2.title"] })).toEqual({
      kind: "item",
      list: "items",
      index: 2,
      names: ["title"],
    });
  });

  it("elementul de listă apăsat în afara câmpurilor lui", () => {
    expect(clickedView({ item: "items.0" })).toEqual({
      kind: "item",
      list: "items",
      index: 0,
      names: [],
    });
  });

  it("nimic anume: toată secțiunea", () => {
    expect(clickedView({})).toBeNull();
    expect(clickedView({ fields: [] })).toBeNull();
  });
});
