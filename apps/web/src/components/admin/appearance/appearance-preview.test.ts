import { describe, expect, it } from "vitest";
import { getMessages } from "@/messages";

describe("exemplul din previzualizarea «Aspect»", () => {
  const preview = getMessages().admin.appearance.preview;

  it("e neutru: titlu, accent, text și cele două carduri, fără legătură cu un domeniu anume", () => {
    expect({
      title: preview.heroTitle,
      accent: preview.heroAccent,
      lede: preview.heroLede,
      cards: preview.cardNames.map((name, index) => [name, preview.cardPrices[index]]),
    }).toEqual({
      title: "Magazinul tău, pregătit pentru",
      accent: "fiecare client.",
      lede: "Produse alese cu grijă, livrate la tine acasă.",
      cards: [
        ["Produs de exemplu A", "129 lei"],
        ["Produs de exemplu B", "89 lei"],
      ],
    });
  });
});
