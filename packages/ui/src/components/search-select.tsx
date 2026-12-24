"use client";

import { ChevronDown } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type InputHTMLAttributes,
  type KeyboardEvent,
} from "react";
import { cn } from "../lib/cn";
import { exactOption, filterOptions, type SearchOption } from "../lib/search-options";

export interface SearchSelectProps extends Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "type" | "role"
> {
  options: readonly SearchOption[];
  /** Codul opțiunii alese; "" = nimic ales. */
  value: string;
  onValueChange: (value: string) => void;
  listLabel: string;
  noResultsText: string;
  /** Anunțul pentru cititoarele de ecran: câte opțiuni se potrivesc. */
  resultsText: (count: number) => string;
  wrapperClassName?: string;
}

/**
 * Listă cu căutare (tipar ARIA `combobox` + `listbox`), pentru liste prea lungi pentru un `<select>`. Alegerea se face cu
 * clic, cu Enter sau tastând numele întreg (și la completarea automată a browserului); un text care nu e o opțiune nu se
 * păstrează: câmpul revine la alegerea de dinainte, iar golit înseamnă nimic ales.
 */
export function SearchSelect({
  options,
  value,
  onValueChange,
  listLabel,
  noResultsText,
  resultsText,
  wrapperClassName,
  className,
  id,
  disabled,
  onBlur,
  ...props
}: SearchSelectProps) {
  const generated = useId();
  const inputId = id ?? generated;
  const listId = `${inputId}-list`;
  const input = useRef<HTMLInputElement>(null);
  /** `null` = câmpul arată alegerea; altfel, ce se tastează acum. */
  const [query, setQuery] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const selected = options.find((option) => option.value === value);
  const shown = query ?? selected?.label ?? "";
  const matches = query === null ? [...options] : filterOptions(options, query);

  const commit = (next: string) => {
    setQuery(null);
    setOpen(false);
    if (next !== value) onValueChange(next);
  };

  const show = () => {
    if (open) return;
    const index = matches.findIndex((option) => option.value === value);
    setActive(Math.max(index, 0));
    setOpen(true);
  };

  /** La părăsirea câmpului: numele întreg alege, golirea șterge, orice altceva se uită. */
  const settle = () => {
    setOpen(false);
    if (query === null) return;
    const match = exactOption(options, query);
    if (match) commit(match.value);
    else if (query.trim() === "") commit("");
    else setQuery(null);
  };

  // Lista poate sosi după text (localitățile după județ, la completarea automată).
  useEffect(() => {
    if (query === null || document.activeElement === input.current) return;
    const match = exactOption(options, query);
    if (match) commit(match.value);
  }, [options]);

  useEffect(() => {
    if (open) document.getElementById(`${listId}-${active}`)?.scrollIntoView({ block: "nearest" });
  }, [open, active, listId]);

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) return show();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => Math.min(Math.max(current + step, 0), matches.length - 1));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      const option = matches[active];
      if (option) commit(option.value);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      event.stopPropagation();
      setQuery(null);
      setOpen(false);
    }
  };

  return (
    <div className={cn("relative", wrapperClassName)}>
      <input
        {...props}
        ref={input}
        id={inputId}
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={open && matches[active] ? `${listId}-${active}` : undefined}
        spellCheck={false}
        disabled={disabled}
        value={shown}
        onChange={(event) => {
          const text = event.target.value;
          setQuery(text);
          setActive(0);
          // completarea automată scrie fără ca câmpul să fie focalizat
          if (document.activeElement !== event.target) {
            const match = exactOption(options, text);
            if (match) commit(match.value);
          } else setOpen(true);
        }}
        onClick={(event) => {
          event.currentTarget.select();
          show();
        }}
        onKeyDown={onKeyDown}
        onBlur={(event) => {
          settle();
          onBlur?.(event);
        }}
        className={cn(
          "h-(--control-h) w-full rounded-md border border-line-input bg-surface-page pl-3 pr-10 text-(length:--control-text) text-ink " +
            "placeholder:text-ink-placeholder focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand " +
            "focus-visible:ring-offset-2 focus-visible:ring-offset-surface-page disabled:cursor-not-allowed disabled:opacity-60 " +
            "aria-[invalid=true]:border-tone-problem-fg",
          className,
        )}
      />
      <ChevronDown
        aria-hidden="true"
        className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-ink-secondary"
      />
      {open && !disabled ? (
        <ul
          id={listId}
          role="listbox"
          aria-label={listLabel}
          // apăsarea în listă nu scoate câmpul din focus
          onMouseDown={(event) => event.preventDefault()}
          className="absolute inset-x-0 top-full z-50 mt-1 max-h-72 overflow-y-auto overscroll-contain rounded-md border border-line-input bg-surface-page py-1 text-ink shadow-popover"
        >
          {matches.map((option, index) => (
            <li
              key={option.value}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={option.value === value}
              onClick={() => commit(option.value)}
              className={cn(
                "flex min-h-11 cursor-pointer items-center px-3 py-1 text-(length:--control-text) md:min-h-9",
                index === active && "bg-surface-subtle",
                option.value === value && "font-semibold",
              )}
            >
              {option.label}
            </li>
          ))}
          {matches.length === 0 ? (
            <li role="presentation" className="px-3 py-2 text-sm text-ink-secondary">
              {noResultsText}
            </li>
          ) : null}
        </ul>
      ) : null}
      <span aria-live="polite" className="sr-only">
        {open && query !== null ? resultsText(matches.length) : ""}
      </span>
    </div>
  );
}
