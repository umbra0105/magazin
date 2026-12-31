"use client";

import { useEffect, useState, useTransition, type FormEvent } from "react";
import type { TargetOption } from "@ecom/core";
import { Button, Dialog, Input, Label } from "@ecom/ui";
import { searchMenuTargets } from "@/app/(admin)/admin/continut/meniuri/actions";
import { getMessages } from "@/messages";
import { adminPortal } from "./admin-portal";
import { UntilActive } from "@/components/until-active";

const m = getMessages().admin.content.menus;

/** Alegerea țintei dintr-o listă de căutare (pagină, categorie, colecție, marcă, produs). */
export function TargetPicker({
  linkType,
  onClose,
  onChoose,
}: {
  linkType: keyof typeof m.types;
  onClose: () => void;
  onChoose: (target: TargetOption) => void;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<TargetOption[] | null>(null);
  const [problem, setProblem] = useState(false);
  const [pending, startTransition] = useTransition();

  const search = (q: string) => {
    startTransition(async () => {
      try {
        const result = await searchMenuTargets({ linkType, q });
        setProblem(!result.ok);
        if (result.ok) setResults(result.results);
      } catch {
        setProblem(true);
      }
    });
  };

  // prima listă apare imediat; căutarea o restrânge
  useEffect(() => {
    search("");
  }, []);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    event.stopPropagation();
    search(query);
  };

  // în afara formularului meniurilor: dialogul are propriul formular de căutare
  return adminPortal(
    <Dialog
      open
      onClose={onClose}
      title={m.picker.title(m.types[linkType])}
      closeLabel={m.close}
      className="max-w-lg"
    >
      <form onSubmit={submit} noValidate className="flex items-end gap-2">
        <UntilActive>
          <div className="flex flex-1 flex-col gap-1">
            <Label htmlFor="target-search">{m.picker.search}</Label>
            <Input
              id="target-search"
              value={query}
              maxLength={120}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <Button type="submit" variant="outline" disabled={pending}>
            {m.picker.submit}
          </Button>
        </UntilActive>
      </form>
      {problem ? (
        <p role="alert" className="text-body text-tone-problem-fg">
          {m.errors.generic}
        </p>
      ) : null}
      <p role="status" className="sr-only">
        {pending ? m.picker.searching : ""}
      </p>
      {results && results.length === 0 ? <p className="text-body">{m.picker.empty}</p> : null}
      <ul data-target-results className="flex flex-col gap-1">
        {(results ?? []).map((result) => (
          <li key={result.id}>
            <button
              type="button"
              onClick={() => onChoose(result)}
              aria-label={m.picker.choose(result.label)}
              className="flex min-h-(--control-h) w-full flex-col items-start rounded-md px-3 py-1 text-left hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
            >
              <span className="text-body">{result.label}</span>
              <span className="text-label text-ink-secondary">{result.detail}</span>
            </button>
          </li>
        ))}
      </ul>
    </Dialog>,
  );
}
