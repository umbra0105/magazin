"use client";

import { ChevronDown } from "lucide-react";
import { useState, type ReactNode } from "react";

/**
 * Întrebările unei categorii (Faza 16c), ca acordeon: întrebarea e un buton într-un titlu, cu `aria-expanded` și
 * `aria-controls`; mai multe răspunsuri pot fi deschise odată. Răspunsurile vin randate de pe server și stau în pagină
 * și când sunt închise.
 */
export function FaqAccordion({
  items,
  level,
}: {
  items: readonly { id: string; question: string; answer: ReactNode }[];
  /** Nivelul titlului întrebării: 3 sub un titlu de categorie, altfel 2. */
  level: 2 | 3;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  const Heading = level === 2 ? "h2" : "h3";
  const toggle = (id: string) =>
    setOpen((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="flex flex-col divide-y divide-border border-y border-border">
      {items.map((item) => {
        const expanded = open.has(item.id);
        return (
          <div key={item.id}>
            <Heading className="text-base font-semibold">
              <button
                type="button"
                id={`faq-question-${item.id}`}
                aria-expanded={expanded}
                aria-controls={`faq-answer-${item.id}`}
                onClick={() => toggle(item.id)}
                className="flex min-h-11 w-full items-center justify-between gap-4 rounded-sm py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                <span className="min-w-0 break-words">{item.question}</span>
                <ChevronDown
                  aria-hidden="true"
                  className={`size-5 shrink-0 transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`}
                />
              </button>
            </Heading>
            <div
              id={`faq-answer-${item.id}`}
              role="region"
              aria-labelledby={`faq-question-${item.id}`}
              hidden={!expanded}
              className="pb-5"
            >
              {item.answer}
            </div>
          </div>
        );
      })}
    </div>
  );
}
