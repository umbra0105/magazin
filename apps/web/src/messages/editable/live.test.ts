/** Citirea textelor de către magazin: fără schimbări e ca înainte; o schimbare publicată se vede oriunde e folosit textul. */
import { afterEach, describe, expect, it } from "vitest";
import { getMessages } from "../index";
import { getStoreMessages } from "../store";
import { liveTexts } from "./live";
import { markText, markedHashes, stripMarks, textHash } from "./marks";
import { setPublishedTexts, setRequestTexts } from "./text-store";

const source = {
  title: "Coșul tău",
  list: ["unu", "doi"],
  nested: { count: 3 },
  greet: (name: string) => `Salut, ${name}`,
};

afterEach(() => {
  setPublishedTexts({});
  setRequestTexts(() => null);
});

describe("mesajele vii", () => {
  it("fără schimbări, întorc exact ce scrie în cod", () => {
    const live = liveTexts(source);
    expect(live.title).toBe("Coșul tău");
    expect([...live.list]).toEqual(["unu", "doi"]);
    expect(live.list).toHaveLength(2);
    expect(live.nested.count).toBe(3);
    expect(live.greet("Ana")).toBe("Salut, Ana");
  });

  it("magazinul citește textul publicat în locul celui din cod, prin ambele căi", () => {
    const cart = getStoreMessages().storefront.cart;
    const original = cart.title;
    setPublishedTexts({
      "storefront.cart.title": "Sacoșa ta",
      "storefront.cart.itemCount#few": "Ai {numar} lucruri",
      "richText.tableLabel": "Tabel lat",
    });
    expect(cart.title).toBe("Sacoșa ta");
    expect(getMessages().storefront.cart.title).toBe("Sacoșa ta");
    expect(cart.itemCount(5)).toBe("Ai 5 lucruri");
    expect(cart.itemCount(1)).not.toContain("lucruri");
    expect(getMessages().richText.tableLabel).toBe("Tabel lat");
    setPublishedTexts({});
    expect(cart.title).toBe(original);
  });

  it("o valoare cu semne speciale rămâne text", () => {
    setPublishedTexts({ "storefront.cart.remove": "Scoate {produs}" });
    expect(getStoreMessages().storefront.cart.remove("«$&» {numar}")).toBe("Scoate «$&» {numar}");
  });

  it("în previzualizare, textul ciornei poartă invizibil cheia lui; publicul nu primește nimic", () => {
    setRequestTexts(() => ({ texts: { "storefront.cart.title": "Ciornă" }, decorate: markText }));
    const marked = getStoreMessages().storefront.cart.title;
    expect(marked).not.toBe("Ciornă");
    expect(stripMarks(marked)).toBe("Ciornă");
    expect(markedHashes(marked)).toEqual([textHash("storefront.cart.title")]);
    expect(markedHashes(getStoreMessages().storefront.cart.itemCount(5))).toEqual([
      textHash("storefront.cart.itemCount#few"),
    ]);
    setRequestTexts(() => null);
    expect(markedHashes(getStoreMessages().storefront.cart.title)).toEqual([]);
  });

  it("textele de administrare nu se pot schimba de aici", () => {
    const before = getMessages().admin.comingSoon.title;
    setPublishedTexts({ "admin.comingSoon.title": "x" });
    expect(getMessages().admin.comingSoon.title).toBe(before);
  });
});
