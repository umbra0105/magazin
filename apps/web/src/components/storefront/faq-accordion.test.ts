import { createElement, type ReactNode } from "react";
import { prerender } from "react-dom/static.edge";
import { describe, expect, it } from "vitest";
import { faqLd, jsonLdText } from "@/lib/structured-data";
import { FaqAccordion } from "./faq-accordion";

/** Acordeonul întrebărilor (Faza 16c): închis la început, butonul legat de răspuns, răspunsul prezent în HTML. */
async function html(node: ReactNode): Promise<string> {
  const { prelude } = await prerender(node);
  return new Response(prelude).text();
}

const items = [
  { id: "a1", question: "Cât durează livrarea?", answer: createElement("p", null, "Două zile.") },
  { id: "a2", question: "Se poate returna?", answer: createElement("p", null, "Da.") },
];

describe("acordeonul întrebărilor", () => {
  it("fiecare întrebare e un buton într-un titlu, închis, legat de răspunsul lui", async () => {
    const out = await html(createElement(FaqAccordion, { items, level: 3 }));
    expect(out.match(/<h3/g)).toHaveLength(2);
    expect(out.match(/<button[^>]*aria-expanded="false"/g)).toHaveLength(2);
    expect(out).toMatch(/<button[^>]*aria-controls="faq-answer-a1"/);
    expect(out).toMatch(/<div[^>]*id="faq-answer-a1"[^>]*hidden/);
    expect(out).toMatch(/aria-labelledby="faq-question-a2"/);
    expect(out).toContain("Două zile.");
    expect(out).not.toContain("<h1");
  });

  it("nivelul titlului urmează pagina", async () => {
    const out = await html(createElement(FaqAccordion, { items, level: 2 }));
    expect(out.match(/<h2/g)).toHaveLength(2);
    expect(out).not.toContain("<h3");
  });
});

describe("FAQPage", () => {
  it("poartă întrebările date, iar textul nu poate închide eticheta de script", () => {
    const data = faqLd([{ question: "De ce </script>?", answerHtml: "<p>Pentru că.</p>" }]);
    expect(data).toMatchObject({
      "@type": "FAQPage",
      mainEntity: [
        {
          "@type": "Question",
          name: "De ce </script>?",
          acceptedAnswer: { "@type": "Answer", text: "<p>Pentru că.</p>" },
        },
      ],
    });
    expect(jsonLdText(data)).not.toContain("<");
  });
});
