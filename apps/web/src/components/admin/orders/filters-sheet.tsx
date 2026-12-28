"use client";

import { X } from "lucide-react";
import { useEffect, useRef } from "react";

/**
 * Pe telefon, filtrele comenzilor stau într-o foaie de jos (același formular, fără câmpuri dublate): aici sunt fundalul și
 * antetul cu închidere ale foii. Se închide și cu Esc; focusul se întoarce pe butonul de filtre.
 */
export function FiltersSheetChrome({ title, closeLabel }: { title: string; closeLabel: string }) {
  const ref = useRef<HTMLDivElement>(null);

  const close = () => {
    const details = ref.current?.closest("details");
    if (!details) return;
    details.open = false;
    details.querySelector("summary")?.focus();
  };

  useEffect(() => {
    const details = ref.current?.closest("details");
    if (!details) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    details.addEventListener("keydown", onKey);
    return () => details.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div ref={ref} className="md:hidden">
      <div aria-hidden="true" onClick={close} className="fixed inset-0 z-40 bg-scrim" />
      <div className="fixed inset-x-0 bottom-[75dvh] z-50 flex items-center justify-between gap-3 rounded-t-lg border-b border-line-subtle bg-surface-page py-2 pl-4 pr-2">
        <span className="text-section">{title}</span>
        <button
          type="button"
          onClick={close}
          aria-label={closeLabel}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
    </div>
  );
}
