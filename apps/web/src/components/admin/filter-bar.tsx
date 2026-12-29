"use client";

import { SlidersHorizontal } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Button, useIsPhone } from "@ecom/ui";
import { getMessages } from "@/messages";
import { withSearchPlaceholder } from "./search-placeholder";

const m = getMessages().admin.phone;

/**
 * Bara de filtre a unei liste (docs/17 §4.1 și §3.1). De la `md` în sus un singur rând care se rupe doar când nu încape: căutarea,
 * selectoarele, apoi «Caută». Pe telefon:
 * căutarea și butonul rotund de filtre pe același rând (cu numărul filtrelor active), iar selectoarele apar la atingere;
 * formularul se trimite cu tasta de căutare a tastaturii («Caută» rămâne pentru cititoarele de ecran). Selectoarele rămân în
 * formular și când panoul e închis (se trimit oricum), deci o căutare nu pierde filtrele alese.
 */
export function FilterBar({
  count,
  toggleLabel,
  search,
  submit,
  reset,
  children,
}: {
  /** Câte filtre din panou sunt active (căutarea nu se numără: e mereu vizibilă). */
  count: number;
  /** Numele butonului de filtre; implicit «Filtre (N)». */
  toggleLabel?: string;
  /** Eticheta și câmpul de căutare. */
  search?: ReactNode;
  /** Butonul «Caută» / «Filtrează». */
  submit: ReactNode;
  /** «Resetează filtrele» (doar cu filtre active). */
  reset?: ReactNode;
  /** Selectoarele panoului; lipsă = listă doar cu căutare. */
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const phone = useIsPhone();
  const panelId = useId();
  const hasPanel = Boolean(children);

  const searchRow = search ? (
    <div
      key="search"
      className="flex min-w-0 flex-1 flex-col gap-1.5 md:min-w-56 max-md:[&_label]:sr-only"
    >
      {phone ? withSearchPlaceholder(search) : search}
    </div>
  ) : null;
  const actions = (
    <div key="actions" className="flex shrink-0 flex-wrap items-end gap-2">
      <div
        className={search ? "max-md:sr-only max-md:focus-within:not-sr-only" : undefined}
        data-filter-submit
      >
        {submit}
      </div>
      {hasPanel && (
        <Button
          type="button"
          variant="outline"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((current) => !current)}
          className="relative md:hidden max-md:size-11 max-md:rounded-pill max-md:px-0"
        >
          <SlidersHorizontal aria-hidden="true" className="size-5" />
          <span className="sr-only">{toggleLabel ?? m.filtersToggle(count)}</span>
          {count > 0 && (
            <span
              aria-hidden="true"
              className="absolute -right-1 -top-1 flex size-5 items-center justify-center rounded-pill bg-action text-label text-action-fg"
            >
              {count}
            </span>
          )}
        </Button>
      )}
      <div className="max-md:hidden">{reset}</div>
    </div>
  );
  const panel = hasPanel ? (
    <div
      key="panel"
      id={panelId}
      className={
        open ? "flex basis-full flex-col items-stretch gap-3 md:contents" : "hidden md:contents"
      }
    >
      {children}
      {reset && <div className="md:hidden">{reset}</div>}
    </div>
  ) : null;

  // ordinea din pagină urmează ordinea de pe ecran (deci și cea de la tastatură): pe telefon panoul vine sub căutare și buton,
  // pe calculator selectoarele stau între căutare și «Caută»; cheile păstrează câmpurile la schimbarea lățimii
  return (
    <div className="flex flex-wrap items-end gap-3 max-md:gap-x-2">
      {phone ? [searchRow, actions, panel] : [searchRow, panel, actions]}
      {!hasPanel && reset && <div className="basis-full md:hidden">{reset}</div>}
    </div>
  );
}
