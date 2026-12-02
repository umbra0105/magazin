"use client";

import { cn } from "@ecom/ui";
import type { TemplateView } from "@/lib/cms-templates";
import { getMessages } from "@/messages";

const m = getMessages().admin.content;

/**
 * Cardurile de alegere a unui șablon (docs/17 §4, 6a): butoane radio reale, cu numele, descrierea și lista schematică a
 * blocurilor. `empty` adaugă varianta «Gol» (valoarea "").
 */
export function TemplateChoice({
  legend,
  hideLegend = false,
  templates,
  value,
  onChange,
  empty = false,
}: {
  legend: string;
  hideLegend?: boolean;
  templates: readonly TemplateView[];
  value: string;
  onChange: (id: string) => void;
  empty?: boolean;
}) {
  const items: readonly TemplateView[] = empty
    ? [{ id: "", ...m.templates.empty, blocks: [] }, ...templates]
    : templates;
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className={cn("text-section", hideLegend ? "sr-only" : "mb-2")}>{legend}</legend>
      <div className="grid gap-3 md:grid-cols-2">
        {items.map((template) => {
          const chosen = template.id === value;
          const id = `template-${template.id || "empty"}`;
          return (
            <label
              key={template.id}
              data-template={template.id || "empty"}
              className={cn(
                "flex min-h-(--control-h) items-start gap-3 rounded-lg border p-4",
                chosen ? "border-brand bg-surface-subtle" : "border-line-subtle",
              )}
            >
              <input
                type="radio"
                name="template"
                className="mt-0.5 size-4 shrink-0 accent-brand"
                checked={chosen}
                aria-labelledby={`${id}-name`}
                aria-describedby={`${id}-about`}
                onChange={() => onChange(template.id)}
              />
              <span className="flex min-w-0 flex-col gap-1">
                <span id={`${id}-name`} className="text-body font-semibold">
                  {template.name}
                </span>
                <span id={`${id}-about`} className="text-label text-ink-secondary">
                  {template.description}
                </span>
                {template.blocks.length > 0 ? (
                  <span role="list" className="mt-1 flex flex-col gap-1">
                    {template.blocks.map((type, index) => (
                      <span
                        role="listitem"
                        key={`${type}-${index}`}
                        className={cn(
                          "rounded-sm px-2 py-0.5 text-label text-ink-secondary",
                          chosen ? "bg-surface-page" : "bg-surface-subtle",
                        )}
                      >
                        {index + 1}. {m.blocks[type].name}
                      </span>
                    ))}
                  </span>
                ) : null}
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
