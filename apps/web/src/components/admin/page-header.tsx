import type { ReactNode } from "react";

/**
 * Antetul unei pagini de listă din administrare (docs/17 §4.1): titlul cu numărul de elemente («Branduri 12»), o frază de
 * descriere și, dacă e cazul, note (doar citire, doar conținut) pe fundal propriu, fără bordură. Butoanele paginii stau în
 * dreapta titlului de la `md` în sus (`actions`); pe telefon, lângă titlu stau «Selectează», «+» și «⋯» (`phoneActions`),
 * iar descrierea rămâne doar pentru cititoarele de ecran (lista începe cât mai sus).
 */
export function PageHeader({
  title,
  count,
  description,
  notes = [],
  actions,
  phoneActions,
}: {
  title: string;
  /** Numărul de elemente din listă; lipsă = titlul fără număr. */
  count?: number;
  description?: ReactNode;
  notes?: readonly ReactNode[];
  actions?: ReactNode;
  phoneActions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-1">
      <div className="flex items-start justify-between gap-3">
        <h1 className="min-w-0 text-title max-md:py-1.5">
          {title}
          {count !== undefined && (
            <>
              {" "}
              <span className="font-normal text-ink-secondary">
                ({count.toLocaleString("ro-RO")})
              </span>
            </>
          )}
        </h1>
        {actions && (
          <div className="flex flex-wrap justify-end gap-2 max-md:hidden" data-page-actions>
            {actions}
          </div>
        )}
        {phoneActions}
      </div>
      {description && <p className="text-body text-ink-secondary max-md:sr-only">{description}</p>}
      {notes.map((note, index) => (
        <p key={index} role="note" className="mt-2 rounded-lg bg-surface-subtle p-3 text-body">
          {note}
        </p>
      ))}
    </header>
  );
}
