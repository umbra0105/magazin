"use client";

import { Badge, Button, Label, Textarea } from "@ecom/ui";
import { getMessages } from "@/messages";
import type { EditorText } from "./types";

const m = getMessages().admin.storeEditor;

/** Formularul unui text: ce se vede acum, originalul, variabilele de păstrat; textele cerute de lege doar se citesc. */
export function TextForm({
  entry,
  value,
  current,
  unpublished,
  error,
  busy,
  canWrite,
  onValue,
  onApply,
  onOriginal,
}: {
  entry: EditorText;
  value: string;
  /** Cum e textul acum (publicat, cu ciorna peste). */
  current: string;
  unpublished: boolean;
  error: string | undefined;
  busy: boolean;
  canWrite: boolean;
  onValue: (value: string) => void;
  onApply: () => void;
  onOriginal: () => void;
}) {
  const locked = entry.locked !== null;
  const changed = current !== entry.original;
  const describedBy = [
    error ? "store-text-error" : "",
    entry.vars.length > 0 ? "store-text-vars" : "",
  ]
    .join(" ")
    .trim();
  return (
    <div data-text-form={entry.key} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-label text-ink-secondary">{m.areas[entry.area]}</span>
        {locked ? <Badge variant="warning">{m.lockedBadge}</Badge> : null}
        {changed ? <Badge variant="info">{m.changedBadge}</Badge> : null}
        {unpublished ? <Badge variant="warning">{m.draftBadge}</Badge> : null}
      </div>
      {entry.variant ? <p className="text-label">{m.variantLabel(entry.variant)}</p> : null}
      {locked ? (
        <>
          <p className="whitespace-pre-wrap text-body">{current}</p>
          <p className="text-body text-ink-secondary">
            {m.locked[entry.locked as keyof typeof m.locked]}
          </p>
        </>
      ) : (
        <>
          <div className="flex flex-col gap-1">
            <Label htmlFor="store-text">{m.textLabel}</Label>
            <Textarea
              id="store-text"
              rows={Math.min(8, Math.max(2, Math.ceil(value.length / 34)))}
              maxLength={2000}
              value={value}
              readOnly={!canWrite}
              aria-invalid={error ? true : undefined}
              aria-describedby={describedBy || undefined}
              onChange={(event) => onValue(event.target.value)}
            />
            {error ? (
              <p id="store-text-error" role="alert" className="text-label text-tone-problem-fg">
                {error}
              </p>
            ) : null}
            {entry.vars.length > 0 ? (
              <p id="store-text-vars" className="text-label text-ink-secondary">
                {m.varsHelp(entry.vars.map((name) => `{${name}}`).join(", "))}
              </p>
            ) : null}
          </div>
          {changed ? (
            <div className="flex flex-col gap-1">
              <span className="text-label text-ink-secondary">{m.originalLabel}</span>
              <p className="whitespace-pre-wrap text-body">{entry.original}</p>
            </div>
          ) : null}
          {canWrite ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" disabled={busy || value === current} onClick={onApply}>
                {m.apply}
              </Button>
              {changed ? (
                <Button type="button" variant="outline" disabled={busy} onClick={onOriginal}>
                  {m.revertOriginal}
                </Button>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
