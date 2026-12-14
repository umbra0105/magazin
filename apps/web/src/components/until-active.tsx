"use client";

import { useSyncExternalStore, type ReactNode } from "react";

const subscribe = () => () => {};

/**
 * Ține inactive câmpurile și butoanele din interior până când pagina devine activă în browser. Între afișarea HTML-ului de la
 * server și hidratare, ce se scrie într-un câmp se șterge, un clic nu face nimic, iar un formular fără `method` se trimite
 * nativ, cu datele în adresă (Faza 18a: paginile de coș, comandă, cont și autentificare se încarcă din nou).
 *
 * Pe server și la hidratare `fieldset`-ul e `disabled`, iar conținutul e estompat; la navigarea de client e activ din prima.
 * `display: contents` lasă așezarea neschimbată, deci copiii rămân copiii grilei sau coloanei din jur. Nu se folosește peste un
 * formular care merge și fără JavaScript.
 */
export function UntilActive({ children }: { children: ReactNode }) {
  const active = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  return (
    <fieldset
      disabled={!active}
      data-activating={active ? undefined : ""}
      className={active ? "contents" : "contents [&_*]:cursor-progress [&>*]:opacity-50"}
    >
      {children}
    </fieldset>
  );
}
