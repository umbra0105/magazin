import type { ReactNode } from "react";
import type { BlockContext } from "./block-context";

/**
 * MARCAJELE DE EDITARE: temele și componentele spun ce element afișează fiecare câmp, iar editorul de pe pagină îl găsește
 * după `data-cms-field` (calea câmpului în datele blocului: «title», «items.2.image»; mai multe căi, separate prin spațiu).
 * În paginile publice și în previzualizare `context.edit` lipsește, deci nu apare nimic: HTML-ul e cel de dintotdeauna.
 */

/** Atributele unui element care există deja în pagină. */
export function editField(context: BlockContext, ...paths: string[]) {
  return context.edit ? { "data-cms-field": paths.join(" ") } : {};
}

/** Atributul unui element de listă: un clic în el, în afara unui câmp, deschide toate câmpurile elementului. */
export function editItem(context: BlockContext, path: string) {
  return context.edit ? { "data-cms-item": path } : {};
}

/** Un text (sau o imagine) care nu are un element al lui: în editare primește un înveliș fără cutie proprie. */
export function marked<T extends ReactNode>(
  context: BlockContext,
  paths: string,
  node: T,
): T | ReactNode {
  if (!context.edit || node === undefined || node === null || node === false) return node;
  return (
    <span className="contents" data-cms-field={paths}>
      {node}
    </span>
  );
}

/**
 * Numărul din CIORNĂ al unui element de listă: elementele ascunse nu se văd în pagină, dar nu schimbă numerotarea celorlalte.
 */
export function itemAt(context: BlockContext, item: unknown, shown: number): number {
  return context.edit?.itemIndex.get(item) ?? shown;
}
