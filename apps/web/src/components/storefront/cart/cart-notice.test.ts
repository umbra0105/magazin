import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getStoreMessages } from "@/messages/store";
import { CartLive } from "./cart-live";
import { addToCart, dismissNotice, removeLine } from "./cart-store";

const actions = vi.hoisted(() => ({ add: vi.fn(), remove: vi.fn() }));
vi.mock("@/app/(storefront)/cos/actions", () => ({
  addToCartAction: actions.add,
  removeCartLineAction: actions.remove,
}));

const m = getStoreMessages().storefront.cart;
const render = () => renderToStaticMarkup(createElement(CartLive));
const refuse = { ok: false, code: "unavailable", cart: null };

describe("refuzul de la «Adaugă în coș» se vede pe ecran", () => {
  beforeEach(() => {
    actions.add.mockReset();
    actions.remove.mockReset();
  });

  it("adăugare refuzată: mesajul e vizibil, cu buton de închidere", async () => {
    actions.add.mockResolvedValue(refuse);
    await addToCart("v1", undefined, "Pompă");
    const html = render();
    expect(html).toContain(m.errors.unavailable);
    expect(html).toContain("data-cart-notice");
    expect(html).not.toContain("sr-only");
    expect(html).toContain(`aria-label="${m.dismissNotice}"`);
    dismissNotice();
    expect(render()).not.toContain(m.errors.unavailable);
  });

  it("adăugare căzută (rețea): tot vizibil", async () => {
    actions.add.mockRejectedValue(new Error("rețea"));
    await addToCart("v1", undefined, "Pompă");
    expect(render()).toContain("data-cart-notice");
  });

  it("adăugare reușită: doar anunțul pentru cititoarele de ecran, iar refuzul dispare", async () => {
    actions.add.mockResolvedValue(refuse);
    await addToCart("v1", undefined, "Pompă");
    actions.add.mockResolvedValue({ ok: true, cart: null });
    await addToCart("v1", undefined, "Pompă");
    const html = render();
    expect(html).toContain("sr-only");
    expect(html).not.toContain("data-cart-notice");
  });

  it("celelalte acțiuni ale coșului rămân cum erau", async () => {
    actions.remove.mockResolvedValue(refuse);
    await removeLine("v1", "Pompă");
    expect(render()).not.toContain("data-cart-notice");
  });
});
