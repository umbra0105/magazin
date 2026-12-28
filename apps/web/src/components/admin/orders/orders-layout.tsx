"use client";

import { Columns3, Rows3 } from "lucide-react";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { cn } from "@ecom/ui";
import {
  chooseOrdersLayout,
  currentOrdersLayout,
  type OrdersLayout,
} from "@/lib/orders-layout-choice";
import { getMessages } from "@/messages";

const t = getMessages().admin.orders.board;

const LayoutContext = createContext<{
  forced: OrdersLayout | null;
  choose: (layout: OrdersLayout) => void;
} | null>(null);

/**
 * Rădăcina ecranului de comenzi: ține ce cere adresa (`afisare=`). Fără adresă, contează alegerea salvată, pusă pe <html>
 * înainte de primul paint; CSS-ul din globals.css arată tabla sau tabelul. Ambele sunt în pagină, deci comutarea nu reîncarcă.
 */
export function OrdersLayoutRoot({
  forced: fromUrl,
  children,
}: {
  forced: OrdersLayout | null;
  children: ReactNode;
}) {
  const [forced, setForced] = useState(fromUrl);
  useEffect(() => setForced(fromUrl), [fromUrl]);

  const choose = (layout: OrdersLayout) => {
    chooseOrdersLayout(layout);
    setForced(layout);
    const url = new URL(window.location.href);
    if (url.searchParams.has("afisare")) {
      url.searchParams.delete("afisare");
      window.history.replaceState(window.history.state, "", url);
    }
  };

  return (
    <LayoutContext.Provider value={{ forced, choose }}>
      <div className="flex flex-col gap-4" data-orders-root data-layout={forced ?? undefined}>
        {children}
      </div>
    </LayoutContext.Provider>
  );
}

/** Comutatorul «Tablă» / «Tabel» (doar pe calculator: pe telefon e mereu listă). */
export function LayoutSwitch() {
  const context = useContext(LayoutContext);
  const [current, setCurrent] = useState<OrdersLayout | null>(null);
  const forced = context?.forced ?? null;
  useEffect(() => setCurrent(forced ?? currentOrdersLayout()), [forced]);
  if (!context) return null;

  const options = [
    { id: "tabla" as const, label: t.board, Icon: Columns3 },
    { id: "tabel" as const, label: t.table, Icon: Rows3 },
  ];
  return (
    <div
      role="group"
      aria-label={t.layout}
      className="hidden items-center gap-1 rounded-button bg-surface-subtle p-1 md:flex"
    >
      {options.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          aria-pressed={current === id}
          onClick={() => context.choose(id)}
          className={cn(
            "inline-flex h-(--control-h-compact) items-center gap-1.5 rounded-button px-3 text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
            current === id
              ? "bg-action font-medium text-action-fg"
              : "text-ink hover:bg-surface-hover",
          )}
        >
          <Icon aria-hidden="true" className="size-4" />
          {label}
        </button>
      ))}
    </div>
  );
}
