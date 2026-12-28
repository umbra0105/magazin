"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@ecom/ui";

/**
 * O secțiune din «Acasă» (docs/17 §4.3): pe calculator e un card mereu deschis; cu `collapsible`, pe telefon e un rând care se
 * deschide, cu rezumatul lângă titlu (machetă `C-telefon/panou.html`). Conținutul rămâne în pagină: nu se încarcă la apăsare.
 */
export function HomeSection({
  title,
  summary,
  action,
  collapsible = false,
  className,
  children,
  data,
}: {
  title: string;
  /** Ce se vede pe telefon cât e închisă. */
  summary?: string;
  /** Legătura din antet («Raportul de vânzări»). */
  action?: ReactNode;
  collapsible?: boolean;
  className?: string;
  children: ReactNode;
  /** Atribute `data-*` pentru teste. */
  data?: Record<`data-${string}`, string>;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const closed = collapsible && !open;
  return (
    <section
      aria-labelledby={`${id}-title`}
      className={cn("flex min-w-0 flex-col gap-3 rounded-card bg-surface-subtle p-4", className)}
      {...data}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h2
          id={`${id}-title`}
          className={cn("text-section", collapsible && "max-md:min-w-0 max-md:flex-1")}
        >
          {collapsible ? (
            <>
              <button
                type="button"
                aria-expanded={open}
                aria-controls={`${id}-body`}
                onClick={() => setOpen((value) => !value)}
                className="flex min-h-11 w-full items-center gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand md:hidden"
              >
                <span className="flex-1">{title}</span>
                {summary && (
                  <span className="text-label font-normal text-ink-secondary">{summary}</span>
                )}
                <ChevronDown
                  aria-hidden="true"
                  className={cn("size-4 shrink-0", open && "rotate-180")}
                />
              </button>
              <span className="max-md:hidden">{title}</span>
            </>
          ) : (
            title
          )}
        </h2>
        {action && <div className={cn(closed && "max-md:hidden")}>{action}</div>}
      </div>
      <div
        id={`${id}-body`}
        className={cn("flex min-w-0 flex-col gap-3", closed && "max-md:hidden")}
      >
        {children}
      </div>
    </section>
  );
}
