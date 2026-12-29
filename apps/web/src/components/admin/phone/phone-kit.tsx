"use client";

import { Ellipsis, Plus } from "lucide-react";
import Link from "next/link";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import {
  BottomSheet,
  Button,
  buttonVariants,
  cn,
  CompactList,
  CompactRow,
  useIsPhone,
} from "@ecom/ui";
import { getMessages } from "@/messages";

const t = getMessages().admin.phone;

const TOUCH = "min-h-11";

/** O alegere din «⋯» (sortare, vedere): rând de 44 px cu bifă la cea curentă. */
export const PHONE_CHOICE =
  "flex min-h-11 items-center justify-between gap-3 rounded-md text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand aria-[current]:font-medium";

const SelectionContext = createContext<{
  selecting: boolean;
  setSelecting: (value: boolean) => void;
} | null>(null);

/** Modul de selecție al unei liste, comun antetului («Selectează») și listei. */
export function PhoneSelectionProvider({ children }: { children: ReactNode }) {
  const [selecting, setSelecting] = useState(false);
  return (
    <SelectionContext.Provider value={{ selecting, setSelecting }}>
      {children}
    </SelectionContext.Provider>
  );
}

export function usePhoneSelecting(): boolean {
  return useContext(SelectionContext)?.selecting ?? false;
}

/**
 * Butoanele din dreapta titlului pe telefon (docs/17 §3.1): «Selectează», «+» și «⋯». În «⋯» stau lucrurile folosite rar
 * (sortare, import, export, vederi), primite gata randate.
 */
export function PhoneHeaderActions({
  canSelect = false,
  add,
  more,
  moreTitle,
}: {
  canSelect?: boolean;
  add?: { href: string; label: string };
  more?: ReactNode;
  moreTitle?: string;
}) {
  const context = useContext(SelectionContext);
  const [open, setOpen] = useState(false);
  return (
    <div className="flex shrink-0 items-center gap-1 md:hidden">
      {canSelect && context && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className={cn(TOUCH, "text-link")}
          aria-pressed={context.selecting}
          onClick={() => context.setSelecting(!context.selecting)}
        >
          {context.selecting ? t.done : t.select}
        </Button>
      )}
      {add && (
        <Link
          href={add.href}
          aria-label={add.label}
          className={cn(buttonVariants({ variant: "ghost", size: "icon" }), "size-11")}
        >
          <Plus aria-hidden="true" className="size-5" />
        </Link>
      )}
      {more && (
        <>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="size-11"
            aria-label={t.more}
            aria-haspopup="dialog"
            onClick={() => setOpen(true)}
          >
            <Ellipsis aria-hidden="true" className="size-5" />
          </Button>
          <BottomSheet
            open={open}
            onClose={() => setOpen(false)}
            title={moreTitle ?? t.moreTitle}
            closeLabel={t.close}
          >
            <div
              className="flex flex-col gap-3 [&_a]:min-h-11 [&_button]:min-h-11"
              // o legătură duce la alt ecran: foaia se închide
              onClick={(event) => {
                if ((event.target as HTMLElement).closest("a")) setOpen(false);
              }}
            >
              {more}
            </div>
          </BottomSheet>
        </>
      )}
    </div>
  );
}

export interface PhoneItem {
  id: string;
  title: ReactNode;
  value?: ReactNode;
  subtitle?: ReactNode;
  badge?: ReactNode;
  leading?: ReactNode;
  /** Numele casetei de bifat («Selectează X»). */
  selectLabel?: string;
  /** Rândul fără foaie deschide direct pagina. */
  href?: string;
  /** Foaia de jos: titlul, datele, ce se poate schimba și butoanele. */
  sheetTitle?: string;
  facts?: readonly { label: string; value: ReactNode }[];
  sheet?: ReactNode;
  actions?: ReactNode;
  /** Acțiunile își deschid dialogul din foaie (îl dețin ele): foaia rămâne montată la atingere. */
  keepOpen?: boolean;
  /** Foaia a fost închisă (renunțarea la o ciornă ținută de listă). */
  onDismiss?: () => void;
  /** Atribute `data-*` pentru teste. */
  data?: Record<`data-${string}`, string>;
}

export interface PhoneSelection {
  selected: ReadonlySet<string>;
  onToggle: (id: string) => void;
  onSetAll: (ids: string[]) => void;
}

/**
 * Lista de pe telefon (docs/17 §3.1): rânduri de două linii; atingerea deschide foaia elementului (sau pagina lui). Bifele apar
 * doar după «Selectează», iar acțiunile în masă stau în banda de jos (`bulk`).
 */
export function PhoneList({
  label,
  items,
  selection,
  bulk,
  className,
}: {
  label: string;
  items: readonly PhoneItem[];
  selection?: PhoneSelection;
  bulk?: ReactNode;
  className?: string;
}) {
  const selecting = usePhoneSelecting() && selection !== undefined;
  const phone = useIsPhone();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = items.find((item) => item.id === openId) ?? null;
  const hasSheet = (item: PhoneItem) => Boolean(item.facts || item.sheet || item.actions);

  const key = items.map((item) => item.id).join(",");
  // pe telefon, altă pagină de listă sau ieșirea din selecție golește bifele (tabelul de pe calculator își ține singur selecția)
  useEffect(() => {
    if (phone && !selecting) selection?.onSetAll([]);
  }, [key, selecting, phone]);

  return (
    <div className={cn("md:hidden", className)}>
      <CompactList label={label} className="-mx-4">
        {items.map((item) => (
          <CompactRow
            key={item.id}
            title={item.title}
            {...(item.value !== undefined && { value: item.value })}
            {...(item.subtitle !== undefined && { subtitle: item.subtitle })}
            {...(item.badge !== undefined && { badge: item.badge })}
            {...(item.leading !== undefined && { leading: item.leading })}
            {...(item.data && { data: item.data })}
            {...(selecting && selection
              ? {
                  selection: {
                    checked: selection.selected.has(item.id),
                    label: item.selectLabel ?? t.selectRow,
                    onToggle: () => selection.onToggle(item.id),
                  },
                }
              : hasSheet(item)
                ? { onOpen: () => setOpenId(item.id) }
                : item.href
                  ? { href: item.href, linkAs: Link }
                  : {})}
          />
        ))}
      </CompactList>

      {selecting && selection && bulk && (
        <>
          <div className="h-24" aria-hidden="true" />
          <div
            role="region"
            aria-label={t.selectedCount(selection.selected.size)}
            data-phone-bulk
            className="fixed inset-x-0 bottom-(--bottom-offset) z-20 flex max-h-[50dvh] flex-col gap-2 overflow-y-auto border-t border-line-subtle bg-surface-page px-4 py-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-body font-medium" data-phone-selected>
                {t.selectedCount(selection.selected.size)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className={cn(TOUCH, "text-link")}
                onClick={() =>
                  selection.onSetAll(
                    selection.selected.size >= items.length ? [] : items.map((item) => item.id),
                  )
                }
              >
                {t.all}
              </Button>
            </div>
            {bulk}
          </div>
        </>
      )}

      <BottomSheet
        open={open !== null}
        onClose={() => {
          open?.onDismiss?.();
          setOpenId(null);
        }}
        title={open?.sheetTitle ?? (typeof open?.title === "string" ? open.title : t.details)}
        closeLabel={t.close}
        footer={
          open && (open.actions || open.href) ? (
            <div
              className="flex w-full flex-wrap gap-2 [&>*]:min-h-11 [&>*]:grow [&>*]:basis-2/5"
              // acțiunea pornită își deschide dialogul ei (sau duce la alt ecran): foaia se închide
              onClick={(event) => {
                const closers = open.keepOpen ? "a" : "a, button";
                const hit = (event.target as HTMLElement).closest(closers);
                if (hit && !hit.closest("dialog dialog")) setOpenId(null);
              }}
            >
              {open.href && (
                <Link href={open.href} className={buttonVariants({ variant: "outline" })}>
                  {t.open}
                </Link>
              )}
              {open.actions}
            </div>
          ) : undefined
        }
      >
        {open?.facts && (
          <dl className="divide-y divide-line-subtle text-body">
            {open.facts.map((fact) => (
              <div key={fact.label} className="flex justify-between gap-4 py-2.5">
                <dt className="shrink-0 text-ink-secondary">{fact.label}</dt>
                <dd className="min-w-0 text-right wrap-anywhere">{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {open?.sheet && <div className="flex flex-col gap-3 pt-3">{open.sheet}</div>}
      </BottomSheet>
    </div>
  );
}
