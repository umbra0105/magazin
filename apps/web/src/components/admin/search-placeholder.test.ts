import { createElement, Fragment } from "react";
import { prerender } from "react-dom/static.edge";
import { describe, expect, it } from "vitest";
import { withSearchPlaceholder } from "./search-placeholder";

async function html(node: unknown): Promise<string> {
  const { prelude } = await prerender(node as never);
  return new Response(prelude).text();
}

const field = (input: Record<string, unknown>, label = "Număr sau client") =>
  createElement(
    Fragment,
    null,
    createElement("label", { htmlFor: "q" }, label),
    createElement("input", { id: "q", name: "q", ...input }),
  );

describe("textul ajutător al căutării, pe telefon", () => {
  it("un câmp fără text ajutător îl primește din eticheta lui", async () => {
    expect(await html(withSearchPlaceholder(field({})))).toContain(
      'placeholder="Număr sau client"',
    );
  });

  it("un câmp cu text ajutător îl păstrează pe al lui", async () => {
    const out = await html(withSearchPlaceholder(field({ placeholder: "Cod sau nume" })));
    expect(out).toContain('placeholder="Cod sau nume"');
    expect(out).not.toContain('placeholder="Număr sau client"');
  });

  it("găsește câmpul și când stă într-un grup", async () => {
    const out = await html(
      withSearchPlaceholder(createElement("div", null, field({}, "Titlu sau adresă"))),
    );
    expect(out).toContain('placeholder="Titlu sau adresă"');
  });

  it("fără etichetă legată nu schimbă nimic", () => {
    const node = createElement("input", { id: "q" });
    expect(withSearchPlaceholder(node)).toBe(node);
  });
});
