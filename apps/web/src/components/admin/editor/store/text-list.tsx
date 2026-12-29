"use client";

import { useMemo, useState } from "react";
import { Badge, Button, Input, Label, Select } from "@ecom/ui";
import { getMessages } from "@/messages";
import type { TextArea } from "@/messages/editable/registry";
import type { EditorText } from "./types";

const m = getMessages().admin.storeEditor;
const PAGE = 60;

/** Fără diacritice și fără majuscule: «cos» găsește «Coș». */
const plain = (value: string): string =>
  value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("ro");

/** Toate textele, cu căutare și filtru pe zonă. */
export function TextList({
  texts,
  values,
  onChoose,
}: {
  texts: readonly EditorText[];
  values: Readonly<Record<string, string>>;
  onChoose: (key: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [area, setArea] = useState<TextArea | "all">("all");
  const [onlyChanged, setOnlyChanged] = useState(false);
  const [shown, setShown] = useState(PAGE);

  const found = useMemo(() => {
    const wanted = plain(query.trim());
    return texts.filter(
      (entry) =>
        (area === "all" || entry.area === area) &&
        (!onlyChanged || entry.key in values) &&
        (wanted === "" ||
          plain(entry.original).includes(wanted) ||
          plain(values[entry.key] ?? "").includes(wanted)),
    );
  }, [texts, values, query, area, onlyChanged]);

  return (
    <div data-text-list className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor="store-search">{m.search}</Label>
        <Input
          id="store-search"
          value={query}
          aria-describedby="store-search-help"
          onChange={(event) => {
            setQuery(event.target.value);
            setShown(PAGE);
          }}
        />
        <p id="store-search-help" className="text-label text-ink-secondary">
          {m.searchHelp}
        </p>
      </div>
      <div className="flex flex-col gap-1">
        <Label htmlFor="store-area">{m.areaLabel}</Label>
        <Select
          id="store-area"
          value={area}
          onChange={(event) => {
            setArea(event.target.value as TextArea | "all");
            setShown(PAGE);
          }}
        >
          {(Object.keys(m.areas) as (TextArea | "all")[]).map((name) => (
            <option key={name} value={name}>
              {m.areas[name]}
            </option>
          ))}
        </Select>
      </div>
      <label className="flex min-h-(--control-h) items-center gap-2 text-body">
        <input
          type="checkbox"
          className="size-4 accent-brand"
          checked={onlyChanged}
          onChange={(event) => setOnlyChanged(event.target.checked)}
        />
        {m.onlyChanged}
      </label>
      <p role="status" className="text-label text-ink-secondary">
        {found.length === 0 ? m.noResults : m.results(found.length)}
      </p>
      <ul className="flex flex-col gap-2">
        {found.slice(0, shown).map((entry) => {
          const value = values[entry.key] ?? entry.original;
          return (
            <li key={entry.key}>
              <button
                type="button"
                data-text-key={entry.key}
                aria-label={m.choose(value)}
                onClick={() => onChoose(entry.key)}
                className="flex min-h-11 w-full flex-col items-start gap-1 rounded-lg border border-line-subtle p-2 text-left hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                <span className="text-body">{value}</span>
                <span className="flex flex-wrap items-center gap-2 text-label text-ink-secondary">
                  {m.areas[entry.area]}
                  {entry.variant ? ` · ${entry.variant}` : ""}
                  {entry.locked ? <Badge variant="warning">{m.lockedBadge}</Badge> : null}
                  {entry.key in values ? <Badge variant="info">{m.changedBadge}</Badge> : null}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {found.length > shown ? (
        <div>
          <Button type="button" variant="outline" onClick={() => setShown(shown + PAGE)}>
            {m.more}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
