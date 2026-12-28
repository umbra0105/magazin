"use client";

import { useEffect, useRef } from "react";
import { cn } from "../lib/cn";
import { Button } from "./button";

export interface SaveBarProps {
  /** Salvarea e în curs: butonul e dezactivat și spune «Se salvează…». */
  pending: boolean;
  /** Fără drept de salvare nu există buton (bara rămâne doar cu starea). */
  canSave: boolean;
  /** Formularul are modificări nesalvate: apare mențiunea din `labels.unsavedMark`. */
  dirty: boolean;
  /** Mesajul de stare (ex. «Salvat.»), citit ca `status`. */
  status: string | null;
  /** Eroarea de salvare, citită ca alertă, în tonul Problemă. */
  problem: string | null;
  labels: { save: string; saving: string; unsavedMark: string };
  /**
   * A doua formă a unui tab (ex. variantele din tabul Stoc): bară obișnuită, nelipită, cu buton secundar. Un tab are o singură
   * bară lipită jos și un singur buton principal.
   */
  secondary?: boolean;
  className?: string;
}

/**
 * Bara de salvare a paginii de editare (docs/17 §4.2): lipită de marginea de jos a ferestrei cât timp formularul e mai înalt decât
 * ea (`sticky bottom-0`), pe fundal propriu și cu linie deasupra, ca să nu se vadă conținutul prin ea. Conține singurul buton
 * principal al formularului («Salvează»), mențiunea «modificări nesalvate» și starea salvării. Se pune ca ultim copil al
 * `<form>`-ului: butonul trimite acel formular. Nu ține nicio logică de modificări: starea o dau cei care o folosesc.
 * La o salvare respinsă aduce în vedere primul câmp greșit (secțiunea închisă de pe telefon se deschide singură, din CSS).
 */
export function SaveBar({
  pending,
  canSave,
  dirty,
  status,
  problem,
  labels,
  secondary = false,
  className,
}: SaveBarProps) {
  const ref = useRef<HTMLDivElement>(null);

  // după o salvare respinsă: dacă formularul n-a mutat singur focusul pe un câmp greșit, îl mutăm noi
  useEffect(() => {
    if (!problem) return;
    const frame = requestAnimationFrame(() => {
      const invalid = ref.current
        ?.closest("form")
        ?.querySelector<HTMLElement>('[aria-invalid="true"]');
      if (!invalid) return;
      if (document.activeElement?.getAttribute("aria-invalid") !== "true") invalid.focus();
      (document.activeElement as HTMLElement | null)?.scrollIntoView({ block: "center" });
    });
    return () => cancelAnimationFrame(frame);
  }, [problem]);

  return (
    <div
      ref={ref}
      data-save-bar
      className={cn(
        "flex flex-col gap-2 border-line-control py-3 max-md:-mx-1 max-md:border-t max-md:bg-surface-page max-md:px-1",
        "md:rounded-lg md:border md:bg-surface-subtle md:px-4",
        !secondary && "sticky bottom-0 z-10 md:bottom-3 md:shadow-popover",
        className,
      )}
    >
      {problem && (
        <p
          role="alert"
          data-problem
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {problem}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        {canSave && (
          <Button
            type="submit"
            variant={secondary ? "outline" : "default"}
            disabled={pending}
            className="md:order-last md:ml-auto"
          >
            {pending ? labels.saving : labels.save}
          </Button>
        )}
        {dirty && !pending && (
          <span
            data-unsaved-mark
            className="text-body text-ink-secondary before:mr-1.5 before:inline-block before:size-1.5 before:rounded-full before:bg-brand before:align-middle before:content-['']"
          >
            {labels.unsavedMark}
          </span>
        )}
        <p role="status" className="text-body text-ink-secondary">
          {status}
        </p>
      </div>
    </div>
  );
}
