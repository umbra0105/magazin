import type { ComponentType, ReactNode } from "react";
import { cn } from "../lib/cn";

/**
 * Lista compactă de pe telefon (docs/17 §3.1, macheta `C-telefon`): rânduri de două linii, despărțite de linii subțiri, de la o
 * margine la alta. Rândul întreg e ținta (cel puțin 56 px): deschide detaliile, duce la pagina elementului sau, în modul de
 * selecție, bifează. Restul datelor rămân la atingere. Componentă fără logică: textele și stările vin din afară.
 */
export function CompactList({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <ul
      aria-label={label}
      className={cn("divide-y divide-line-subtle border-y border-line-subtle", className)}
    >
      {children}
    </ul>
  );
}

export interface CompactRowProps {
  /** Linia 1: numele (stânga) și valoarea (dreapta). */
  title: ReactNode;
  value?: ReactNode;
  /** Linia 2: detaliile (stânga) și pastila de stare (dreapta). */
  subtitle?: ReactNode;
  badge?: ReactNode;
  /** Imaginea sau pictograma din stânga (cel mult 40 px). */
  leading?: ReactNode;
  /** Modul de selecție: rândul bifează în loc să deschidă. */
  selection?: { checked: boolean; label: string; onToggle: () => void };
  onOpen?: () => void;
  /** Rândul e legătură spre pagina elementului; `linkAs` = componenta de legătură a aplicației. */
  href?: string;
  linkAs?: ComponentType<{ href: string; className: string; children: ReactNode }> | "a";
  /** Atribute `data-*` pentru teste. */
  data?: Record<`data-${string}`, string>;
}

const ROW = "flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left";
const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand";

export function CompactRow({
  title,
  value,
  subtitle,
  badge,
  leading,
  selection,
  onOpen,
  href,
  linkAs: Anchor = "a",
  data,
}: CompactRowProps) {
  const lines = (
    <>
      {leading !== undefined && <span className="flex shrink-0">{leading}</span>}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-center justify-between gap-3">
          <span className="min-w-0 truncate text-body font-semibold">{title}</span>
          {value !== undefined && (
            <span className="shrink-0 whitespace-nowrap text-body font-semibold tabular-nums">
              {value}
            </span>
          )}
        </span>
        {(subtitle !== undefined || badge !== undefined) && (
          <span className="flex items-center justify-between gap-3">
            <span className="min-w-0 truncate text-label text-ink-secondary">{subtitle}</span>
            {badge !== undefined && <span className="flex shrink-0 gap-1">{badge}</span>}
          </span>
        )}
      </span>
    </>
  );
  const clickable = cn(ROW, "hover:bg-surface-hover", FOCUS);
  return (
    <li {...data}>
      {selection ? (
        <label className={cn(ROW, selection.checked && "bg-surface-subtle")}>
          <input
            type="checkbox"
            className="size-5 shrink-0 accent-brand"
            aria-label={selection.label}
            checked={selection.checked}
            onChange={selection.onToggle}
          />
          {lines}
        </label>
      ) : onOpen ? (
        <button type="button" onClick={onOpen} className={clickable}>
          {lines}
        </button>
      ) : href !== undefined ? (
        <Anchor href={href} className={clickable}>
          {lines}
        </Anchor>
      ) : (
        <div className={ROW}>{lines}</div>
      )}
    </li>
  );
}
