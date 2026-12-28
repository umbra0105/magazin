"use client";

import { ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { cn } from "@ecom/ui";

/**
 * O parte dintr-un card care pe telefon stă închisă, la o apăsare distanță (docs/17 §4.15c); de la `md` se vede mereu, cu
 * titlul ca antet obișnuit. Conținutul rămâne în pagină.
 */
export function PhoneDisclosure({
  title,
  help,
  children,
}: {
  title: string;
  help: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="flex flex-col gap-2 border-t border-line-subtle pt-3">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <h3 className="text-body font-semibold max-md:w-full">
          <button
            type="button"
            aria-expanded={open}
            aria-controls={id}
            onClick={() => setOpen((value) => !value)}
            className="flex min-h-11 w-full items-center justify-between gap-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand md:hidden"
          >
            {title}
            <ChevronDown aria-hidden="true" className={cn("size-4", open && "rotate-180")} />
          </button>
          <span className="max-md:hidden">{title}</span>
        </h3>
        <p className={cn("text-label text-ink-secondary", !open && "max-md:hidden")}>{help}</p>
      </div>
      <div id={id} className={cn(!open && "max-md:hidden")}>
        {children}
      </div>
    </div>
  );
}
