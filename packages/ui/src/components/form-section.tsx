"use client";

import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "../lib/cn";
import { sectionSummary } from "./section-summary";
import { useIsPhone } from "./use-is-phone";

export interface SectionProps {
  /** Prefix pentru `id`-ul titlului (`<id>-title`), legat prin `aria-labelledby`. */
  id: string;
  title?: string;
  /** O frază sub titlu, în text secundar. */
  description?: string;
  /** O acțiune secundară în capul secțiunii, în dreapta titlului. */
  action?: ReactNode;
  /**
   * Pe telefon secțiunea e închisă și se deschide la atingerea titlului (doar la secțiuni de formular, cu titlu). Câmpurile rămân
   * montate, deci nimic completat nu se pierde; o greșeală din interior o deschide.
   */
  collapsible?: boolean;
  /** Valoarea principală arătată lângă titlu pe telefon; lipsă = prima valoare completată din secțiune. */
  summary?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Ce dovedește o greșeală în secțiune (deschide secțiunea închisă). */
export const PROBLEM_SELECTOR = '[aria-invalid="true"], [data-problem], [role="alert"]';

/**
 * Secțiune a unei pagini de editare (docs/17 §4.2). De la `md` în sus: un card pe suprafața secundară, cu titlu (h2) și
 * conținut. Pe telefon, cele `collapsible` sunt rânduri despărțite de linii, închise, cu valoarea principală la vedere; prima
 * secțiune a formularului pornește deschisă.
 */
export function Section({
  id,
  title,
  description,
  action,
  collapsible = false,
  summary,
  className,
  children,
}: SectionProps) {
  const titleId = title ? `${id}-title` : undefined;
  const contentId = `${id}-content`;
  const canCollapse = collapsible && Boolean(title);
  const ref = useRef<HTMLElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const phone = useIsPhone();
  const [open, setOpen] = useState(false);
  const [auto, setAuto] = useState("");

  // prima secțiune a formularului pornește deschisă
  useEffect(() => {
    const element = ref.current;
    if (!canCollapse || !element) return;
    const scope = element.closest("form") ?? element.parentElement;
    if (scope?.querySelector("[data-collapsible-section]") === element) setOpen(true);
  }, [canCollapse]);

  // o greșeală apărută în secțiune o ține deschisă (CSS-ul o arată deja în același cadru, ca focusul să prindă)
  useEffect(() => {
    const content = contentRef.current;
    if (!canCollapse || !content) return;
    const check = () => {
      if (content.querySelector(PROBLEM_SELECTOR)) setOpen(true);
    };
    check();
    const observer = new MutationObserver(check);
    observer.observe(content, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ["aria-invalid", "role", "data-problem"],
    });
    return () => observer.disconnect();
  }, [canCollapse]);

  useEffect(() => {
    if (!canCollapse || !phone || open || summary !== undefined) return;
    const content = contentRef.current;
    if (content) setAuto(sectionSummary(content));
  });

  const value = summary !== undefined ? summary : auto;

  return (
    <section
      ref={ref}
      data-editor-section
      {...(canCollapse ? { "data-collapsible-section": "" } : {})}
      aria-labelledby={titleId}
      className={cn(
        "flex flex-col gap-4 md:rounded-lg md:bg-surface-subtle md:p-5",
        canCollapse
          ? "max-md:gap-0 max-md:border-b max-md:border-line-subtle"
          : "max-md:border-t max-md:border-line-subtle max-md:pt-6 max-md:first:border-t-0 max-md:first:pt-0",
        className,
      )}
    >
      {title && (
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className={cn("flex min-w-0 flex-col gap-1", canCollapse && "max-md:flex-1")}>
            <h2 id={titleId} className="text-section">
              {canCollapse && phone ? (
                <button
                  type="button"
                  aria-expanded={open}
                  aria-controls={contentId}
                  onClick={() => setOpen((current) => !current)}
                  className="flex min-h-14 w-full items-center gap-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {/* un titlu lung se rupe pe rânduri; valoarea primește restul */}
                  <span className="max-w-3/4 shrink-0 break-words">{title}</span>
                  <span
                    data-section-summary
                    aria-hidden="true"
                    className="ml-auto min-w-0 truncate text-body font-normal text-ink-secondary"
                  >
                    {open ? null : value}
                  </span>
                  <ChevronDown
                    aria-hidden="true"
                    className={cn("size-5 shrink-0 text-ink-secondary", open && "rotate-180")}
                  />
                </button>
              ) : canCollapse ? (
                <span className="max-md:flex max-md:min-h-14 max-md:items-center">{title}</span>
              ) : (
                title
              )}
            </h2>
            {description && (
              <p
                className={cn(
                  "text-body text-ink-secondary",
                  canCollapse && !open && "max-md:hidden",
                )}
              >
                {description}
              </p>
            )}
          </div>
          {action && <div className={cn(canCollapse && !open && "max-md:hidden")}>{action}</div>}
        </div>
      )}
      <div
        ref={contentRef}
        id={contentId}
        className={cn(
          "flex flex-col gap-4",
          canCollapse && "max-md:pb-4 max-md:pt-2",
          canCollapse &&
            !open &&
            "max-md:hidden max-md:has-[[aria-invalid=true]]:flex max-md:has-[[data-problem]]:flex max-md:has-[[role=alert]]:flex",
        )}
      >
        {children}
      </div>
    </section>
  );
}
