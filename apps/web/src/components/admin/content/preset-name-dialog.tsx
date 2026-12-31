"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { Button, Dialog, Input, Label } from "@ecom/ui";
import type { ProductActionFailure } from "@/lib/product-action-support";
import { getMessages } from "@/messages";
import { FieldError, errorProps, focusFirstError, type FieldErrors } from "./field-error";
import { UntilActive } from "@/components/until-active";

const m = getMessages().admin.content;

/**
 * Dialogul cu un singur câmp, numele unui bloc salvat (la salvare și la redenumire). Eroarea stă sub câmp; fără validarea
 * nativă a browserului.
 */
export function PresetNameDialog({
  title,
  note,
  confirmLabel,
  initialName = "",
  onSubmit,
  onDone,
  onClose,
}: {
  title: string;
  note?: string;
  confirmLabel: string;
  initialName?: string;
  onSubmit: (name: string) => Promise<{ ok: true } | ProductActionFailure>;
  onDone: (name: string) => void;
  onClose: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(initialName);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const fail = (result: ProductActionFailure) => {
    const message = result.message ?? m.editor.errors.generic;
    const onName =
      result.fields?.["name"] ?? (result.code === "CMS_PRESET_NAME_TAKEN" ? message : undefined);
    setErrors(onName ? { name: onName } : {});
    setProblem(
      onName
        ? null
        : result.fields
          ? m.presets.blockInvalid(Object.values(result.fields)[0] ?? message)
          : message,
    );
    focusFirstError(formRef.current);
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    // evenimentele urcă prin React: salvarea dialogului nu e și salvarea paginii
    event.stopPropagation();
    const sent = name.trim();
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await onSubmit(sent);
        if (!result.ok) return fail(result);
        onDone(sent);
      } catch {
        setProblem(m.editor.errors.generic);
      }
    });
  };

  return (
    <Dialog open onClose={onClose} title={title} closeLabel={m.editor.close} className="max-w-lg">
      <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-4">
        <UntilActive>
          <div className="flex flex-col gap-1">
            <Label htmlFor="preset-name">{m.presets.nameLabel}</Label>
            <Input
              id="preset-name"
              value={name}
              maxLength={80}
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
              {...errorProps(errors, "name", note ? "preset-name-note" : undefined)}
            />
            <FieldError errors={errors} path="name" />
            {note ? (
              <p id="preset-name-note" className="text-label text-ink-secondary">
                {note}
              </p>
            ) : null}
          </div>
          {problem ? (
            <p
              role="alert"
              data-problem
              className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
            >
              {problem}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {m.editor.cancel}
            </Button>
            <Button type="submit" disabled={pending} data-confirm>
              {pending ? m.editor.saving : confirmLabel}
            </Button>
          </div>
        </UntilActive>
      </form>
    </Dialog>
  );
}
