import { createElement, type ReactNode } from "react";
import { prerender } from "react-dom/static.edge";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BlockData } from "@ecom/core";
import type { BlockContext } from "./block-context";

/**
 * Blocul «Produse» cu produse alese manual (Faza 16b): citește DOAR prin cititorul cache-uit al catalogului, arată ce
 * întoarce el, în ordinea lui, iar fără niciun produs vizibil secțiunea dispare.
 */

const readers = vi.hoisted(() => ({ listed: vi.fn(), chosen: vi.fn() }));

vi.mock("@/lib/storefront-catalog", () => ({
  listProductsCached: readers.listed,
  listChosenProductsCached: readers.chosen,
}));
vi.mock("@/components/storefront/catalog/product-grid", () => ({
  ProductGrid: ({ products }: { products: { id: string }[] }) =>
    createElement("ul", null, ...products.map((p) => createElement("li", { key: p.id }, p.id))),
}));

const context = {
  chrome: { storeName: "Magazin", tagline: "", menu: [] },
  cardLayout: "standard",
  format: { currency: "RON", locale: "ro-RO" },
  images: {},
} as unknown as BlockContext;

const data = (over: Partial<BlockData<"products">>): BlockData<"products"> => ({
  title: "Alese pentru tine",
  text: "",
  source: "manual",
  collectionId: null,
  count: 4,
  linkLabel: "",
  linkHref: "",
  productIds: ["c", "a", "b"],
  ...over,
});

async function render(over: Partial<BlockData<"products">> = {}): Promise<string> {
  const { ProductsBlock } = await import("./products-block");
  const node = (await ProductsBlock({
    data: data(over),
    context,
    isPageHeading: false,
    first: false,
  })) as ReactNode;
  const { prelude } = await prerender(node);
  return new Response(prelude).text();
}

// prima încărcare a componentei sub suita întreagă poate depăși 5 secunde
beforeAll(async () => {
  await import("./products-block");
}, 60_000);

beforeEach(() => {
  readers.listed.mockReset().mockResolvedValue({ items: [{ id: "din-lista" }], total: 1 });
  readers.chosen.mockReset().mockResolvedValue([{ id: "c" }, { id: "b" }]);
});

describe("blocul «Produse», sursa «alese manual»", () => {
  it("cere exact produsele alese și arată ce e vizibil, în ordinea primită", async () => {
    const output = await render();
    expect(readers.chosen).toHaveBeenCalledWith(["c", "a", "b"], context.format);
    expect(readers.listed).not.toHaveBeenCalled();
    expect(output).toContain("<li>c</li><li>b</li>");
    expect(output).toContain("Alese pentru tine");
  });

  it("fără niciun produs vizibil, sau fără nimic ales, secțiunea lipsește", async () => {
    readers.chosen.mockResolvedValue([]);
    expect(await render()).toBe("");
    expect(await render({ productIds: undefined })).toBe("");
    expect(await render({ productIds: [] })).toBe("");
  });

  it("celelalte surse rămân pe lista catalogului", async () => {
    expect(await render({ source: "recommended" })).toContain("din-lista");
    expect(readers.chosen).not.toHaveBeenCalled();
  });
});
