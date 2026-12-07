"use client";

import { useState, type KeyboardEvent } from "react";
import { Button, Dialog, Input, Label } from "@ecom/ui";
import { adminPortal } from "@/components/admin/content/admin-portal";
import { getMessages } from "@/messages";

const m = getMessages().admin.legal;

/** Un dialog cu un singur câmp obligatoriu; fără `<form>`, ca un Enter să nu salveze formularul de dedesubt. */
export function RequiredTextDialog({
  title,
  text,
  warning,
  label,
  help,
  confirmLabel,
  maxLength,
  error,
  pending,
  onConfirm,
  onClose,
}: {
  title: string;
  text: readonly string[];
  warning?: string;
  label: string;
  help?: string;
  confirmLabel: string;
  maxLength: number;
  /** Mesajul serverului (de exemplu de ce nu se poate publica). */
  error: string | null;
  pending: boolean;
  onConfirm: (value: string) => void;
  onClose: () => void;
}) {
  const [value, setValue] = useState("");
  const [missing, setMissing] = useState(false);

  const submit = () => {
    if (pending) return;
    if (value.trim() === "") {
      setMissing(true);
      document.getElementById("legal-dialog-field")?.focus();
      return;
    }
    onConfirm(value.trim());
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    submit();
  };

  return adminPortal(
    <Dialog open onClose={onClose} title={title} closeLabel={m.dialogs.close} className="max-w-lg">
      {text.map((line) => (
        <p key={line} className="text-body">
          {line}
        </p>
      ))}
      {warning ? (
        <p className="rounded-lg bg-tone-warning-bg p-3 text-body text-tone-warning-fg">
          {warning}
        </p>
      ) : null}
      <div className="flex flex-col gap-1">
        <Label htmlFor="legal-dialog-field">{label}</Label>
        <Input
          id="legal-dialog-field"
          value={value}
          maxLength={maxLength}
          onKeyDown={onKeyDown}
          onChange={(event) => {
            setValue(event.target.value);
            setMissing(false);
          }}
          aria-invalid={missing || undefined}
          aria-describedby={help ? "legal-dialog-help" : undefined}
        />
        {help ? (
          <p
            id="legal-dialog-help"
            role={missing ? "alert" : undefined}
            className={
              missing ? "text-label text-tone-problem-fg" : "text-label text-ink-secondary"
            }
          >
            {help}
          </p>
        ) : null}
      </div>
      {error ? (
        <p
          role="alert"
          data-dialog-problem
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>
          {m.dialogs.cancel}
        </Button>
        <Button type="button" disabled={pending} onClick={submit} data-confirm>
          {confirmLabel}
        </Button>
      </div>
    </Dialog>,
  );
}

/** Confirmarea înlocuirii ciornei cu textul generat. */
export function ReplaceDraftDialog({
  onConfirm,
  onClose,
}: {
  onConfirm: () => void;
  onClose: () => void;
}) {
  return adminPortal(
    <Dialog
      open
      onClose={onClose}
      title={m.replace.title}
      closeLabel={m.dialogs.close}
      className="max-w-lg"
    >
      <p className="text-body">{m.replace.text}</p>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onClose}>
          {m.dialogs.cancel}
        </Button>
        <Button type="button" variant="outline" onClick={onConfirm} data-confirm>
          {m.replace.confirm}
        </Button>
      </div>
    </Dialog>,
  );
}
