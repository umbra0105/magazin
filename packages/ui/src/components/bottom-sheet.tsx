"use client";

import { X } from "lucide-react";
import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "../lib/cn";

export interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title: string;
  closeLabel: string;
  /** Acțiunile, fixate jos; fiecare buton are cel puțin 44 px. */
  footer?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Conținutul rămâne montat și cu foaia închisă (formulare cu lucru neaplicat). */
  keepMounted?: boolean;
}

/**
 * Foaia de jos de pe telefon (docs/17 §3.1): rezumatul unui element și acțiunile lui, fără să pleci din listă. Pe elementul
 * nativ `<dialog>` (modal): focusul rămâne în foaie, Esc o închide, atingerea fundalului o închide. Are cel mult 85% din
 * înălțimea ecranului; conținutul derulează, acțiunile rămân la vedere.
 */
export function BottomSheet({
  open,
  onClose,
  title,
  closeLabel,
  footer,
  children,
  className,
  keepMounted = false,
}: BottomSheetProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const openRef = useRef(open);
  openRef.current = open;
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      // React urcă `close` și de la un dialog deschis din foaie: doar închiderea foii contează
      onClose={(event) => {
        if (event.target === ref.current && openRef.current) onClose();
      }}
      onClick={(event) => {
        if (event.target === ref.current) onClose();
      }}
      className={cn(
        "mx-0 mb-0 mt-auto max-h-[85dvh] w-full max-w-none overflow-hidden rounded-t-lg bg-surface-page p-0 text-ink shadow-dialog backdrop:bg-scrim",
        className,
      )}
    >
      {(open || keepMounted) && (
        <div className="flex max-h-[85dvh] flex-col">
          <header className="flex items-center justify-between gap-3 py-2 pl-4 pr-2">
            <h2 id={titleId} className="min-w-0 truncate text-section">
              {title}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label={closeLabel}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-ink hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <X aria-hidden="true" className="size-5" />
            </button>
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{children}</div>
          {footer ? (
            <footer className="flex flex-wrap gap-2 border-t border-line-subtle px-4 py-3">
              {footer}
            </footer>
          ) : null}
        </div>
      )}
    </dialog>
  );
}
