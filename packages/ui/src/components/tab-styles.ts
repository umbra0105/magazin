import { cn } from "../lib/cn";

/**
 * Aspectul tab-urilor (docs/17 §3), într-un singur loc: le folosesc `Tabs` (butoane care schimbă un panou) și vederile unei pagini
 * desenate ca legături (`<nav>` cu `Link`, fiecare vedere cu adresa ei). Cel activ: plin, în culoarea principală; celelalte: pe
 * suprafața cardului, cu text secundar; colțurile butoanelor. Înălțimea minimă e a controlului (44 px pe telefon, 36 px de la `md`).
 */
export const TAB_LIST_CLASS = "flex flex-wrap gap-1";

/** Vederile unei liste (legături): pe telefon un singur rând derulabil, ca lista să nu fie împinsă în jos (docs/17 §3.1). */
export const VIEW_LIST_CLASS = cn(
  TAB_LIST_CLASS,
  "max-md:w-full max-md:min-w-0 max-md:flex-nowrap max-md:overflow-x-auto max-md:[&>*]:shrink-0 max-md:[&>*]:whitespace-nowrap",
);

export function tabClass(selected: boolean): string {
  return cn(
    "inline-flex min-h-(--control-h) items-center gap-1.5 rounded-button px-4 text-body transition-colors duration-(--motion)",
    "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-inset",
    selected
      ? "bg-action font-medium text-action-fg"
      : "bg-surface-subtle text-ink-secondary hover:bg-surface-hover hover:text-ink",
  );
}

/** Același tab pe lista derulabilă (`ScrollableTabNav`, `Tabs scrollable`): nu se strânge și nu se rupe. */
export function scrollableTabClass(selected: boolean): string {
  return cn(tabClass(selected), "shrink-0 whitespace-nowrap");
}
