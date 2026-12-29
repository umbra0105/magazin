import { BLOCK_TYPES, createDefaultBlockData, defaultHomeBlocks } from "@ecom/core";
import { describe, expect, it } from "vitest";
import { blockImageId, blockSummary } from "./block-summary";

/** Rezumatul unui bloc (docs/17 §4, 6c): ce vede administratorul pe un card restrâns și în lista blocurilor salvate. */

describe("rezumatul unui bloc", () => {
  it("înlocuiește {magazin} și {slogan} cu numele magazinului și sloganul", () => {
    const values = { storeName: "Magazin Test $&", tagline: "Slogan de test" };
    expect(blockSummary({ title: "{magazin}" }, values)).toBe("Magazin Test $&");
    expect(blockSummary({ title: "Bine ai venit la {magazin}: {slogan}" }, values)).toBe(
      "Bine ai venit la Magazin Test $&: Slogan de test",
    );
    expect(blockSummary({ title: "{magazin}" })).toBe("{magazin}");
  });

  it("ia titlul; fără titlu, numele secțiunii, textul liber sau titlurile elementelor", () => {
    expect(blockSummary({ title: "  Vară   în piscină ", text: "alt" })).toBe("Vară în piscină");
    expect(blockSummary({ title: "", label: "Mărcile noastre" })).toBe("Mărcile noastre");
    expect(
      blockSummary({ html: "<h2>Livrare</h2><p>Preț &amp; termen&nbsp;&lt;3 zile&gt;</p>" }),
    ).toBe("Livrare Preț & termen <3 zile>");
    expect(blockSummary({ items: [{ title: "Livrare" }, { title: "" }, { title: "Retur" }] })).toBe(
      "Livrare · Retur",
    );
    expect(blockSummary({ title: "", text: "Doar text" })).toBe("Doar text");
  });

  it("fără nimic de spus (sau cu date stricate) e gol, fără să cadă", () => {
    for (const data of [{}, { title: 5 }, { items: "x" }, { items: [null] }, { html: "<p></p>" }]) {
      expect(blockSummary(data as Record<string, unknown>)).toBe("");
    }
  });

  it("merge pentru fiecare tip de bloc din registru și pentru pagina de start", () => {
    for (const type of BLOCK_TYPES) {
      expect(typeof blockSummary(createDefaultBlockData(type) as Record<string, unknown>)).toBe(
        "string",
      );
    }
    for (const block of defaultHomeBlocks()) {
      expect(blockSummary(block.data as Record<string, unknown>), block.type).not.toBe("");
    }
  });

  it("miniatura e prima imagine a blocului, la orice adâncime", () => {
    expect(blockImageId({ title: "x", image: { mediaId: "m1", alt: "" } })).toBe("m1");
    expect(blockImageId({ items: [{ image: null }, { image: { mediaId: "m2" } }] })).toBe("m2");
    expect(blockImageId({ image: null, brandIds: ["b1"] })).toBeNull();
  });
});
