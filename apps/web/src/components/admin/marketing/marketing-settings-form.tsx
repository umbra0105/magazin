"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import { Input, Label, SaveBar, Section } from "@ecom/ui";
import { UnsavedChangesProvider, useDirtyFlag } from "@/components/admin/products/unsaved-changes";
import { getMessages } from "@/messages";

/**
 * Formularul de setări al newsletterului și al coșului abandonat (Faza 17c, docs/17 §12). Câmpurile vin dintr-o descriere
 * (`fields`); serverul validează oricum fiecare valoare cu schema ei din registru, iar aici se prinde doar forma (focus pe primul
 * câmp greșit, mesaje proprii în română, fără validare nativă).
 */
export type FieldKind = "int" | "bool" | "lei" | "steps";

export interface FieldSpec {
  name: string;
  kind: FieldKind;
  label: string;
  help?: string;
}

export interface SectionSpec {
  id: string;
  title: string;
  fields: readonly FieldSpec[];
}

export type FormValues = Record<string, string | boolean>;

export type SaveResult = { ok: true } | { ok: false; errors: Record<string, string> };

interface Texts {
  save: string;
  saved: string;
  error: string;
  fixErrors: string;
  invalid: string;
  saving: string;
  unsaved: string;
}

/** Lei scrise de om («300» sau «300,50») în bani întregi; `null` = gol; `undefined` = nu e o sumă. */
export function leiToMinor(raw: string): number | null | undefined {
  const text = raw.trim().replace(/\s/g, "");
  if (text === "") return null;
  if (!/^\d{1,9}([.,]\d{1,2})?$/.test(text)) return undefined;
  const [whole = "0", fraction = ""] = text.replace(",", ".").split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

export const minorToLei = (minor: number | null): string =>
  minor === null ? "" : (minor / 100).toFixed(2).replace(".", ",").replace(/,00$/, "");

function parseSteps(raw: string): number[] | undefined {
  const parts = raw
    .split(/[\s,;]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const numbers = parts.map(Number);
  return parts.length === 3 && numbers.every((value) => Number.isInteger(value))
    ? numbers
    : undefined;
}

export function MarketingSettingsForm(props: {
  sections: readonly SectionSpec[];
  initial: FormValues;
  canSave: boolean;
  texts: Texts;
  save: (values: Record<string, unknown>) => Promise<SaveResult>;
}) {
  return (
    <UnsavedChangesProvider message={getMessages().admin.products.editor.unsavedConfirm}>
      <Form {...props} />
    </UnsavedChangesProvider>
  );
}

function Form({
  sections,
  initial,
  canSave,
  texts,
  save,
}: {
  sections: readonly SectionSpec[];
  initial: FormValues;
  canSave: boolean;
  texts: Texts;
  save: (values: Record<string, unknown>) => Promise<SaveResult>;
}) {
  const router = useRouter();
  const base = useId();
  const [savedValues, setSavedValues] = useState(initial);
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startSave] = useTransition();
  const [focus, setFocus] = useState<{ field: string; tick: number } | null>(null);
  const specs = sections.flatMap((section) => section.fields);

  const dirty = JSON.stringify(form) !== JSON.stringify(savedValues);
  useDirtyFlag("marketing-settings", dirty);
  useEffect(() => {
    if (focus) document.getElementById(`${base}-${focus.field}`)?.focus();
  }, [focus, base]);

  const set = (name: string, value: string | boolean) => {
    setStatus(null);
    setForm((previous) => ({ ...previous, [name]: value }));
  };
  const failWith = (found: Record<string, string>) => {
    setErrors(found);
    setProblem(texts.fixErrors);
    const first = Object.keys(found)[0];
    if (first) setFocus((previous) => ({ field: first, tick: (previous?.tick ?? 0) + 1 }));
  };

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSave || pending) return;
    setProblem(null);
    setStatus(null);
    const found: Record<string, string> = {};
    const values: Record<string, unknown> = {};
    for (const spec of specs) {
      const raw = form[spec.name];
      if (spec.kind === "bool") values[spec.name] = raw === true;
      else if (spec.kind === "int") {
        const value = Number(String(raw).trim());
        if (String(raw).trim() === "" || !Number.isInteger(value)) found[spec.name] = texts.invalid;
        else values[spec.name] = value;
      } else if (spec.kind === "lei") {
        const minor = leiToMinor(String(raw));
        if (minor === undefined) found[spec.name] = texts.invalid;
        else values[spec.name] = minor;
      } else {
        const steps = parseSteps(String(raw));
        if (!steps) found[spec.name] = texts.invalid;
        else values[spec.name] = steps;
      }
    }
    if (Object.keys(found).length > 0) return failWith(found);
    setErrors({});
    startSave(async () => {
      try {
        const result = await save(values);
        if (result.ok) {
          setSavedValues(form);
          setStatus(texts.saved);
          router.refresh();
        } else {
          failWith(
            Object.fromEntries(Object.keys(result.errors).map((key) => [key, texts.invalid])),
          );
        }
      } catch {
        setProblem(texts.error);
      }
    });
  };

  const note = (spec: FieldSpec) =>
    errors[spec.name] ? (
      <p id={`${base}-${spec.name}-error`} role="alert" className="text-label text-tone-problem-fg">
        {errors[spec.name]}
      </p>
    ) : (
      <p id={`${base}-${spec.name}-help`} className="text-label text-ink-secondary">
        {spec.help ?? ""}
      </p>
    );

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      className="flex max-w-3xl flex-col gap-8"
      data-marketing-settings
    >
      {sections.map((section) => (
        <Section key={section.id} id={section.id} title={section.title}>
          {section.fields.map((spec) =>
            spec.kind === "bool" ? (
              <div key={spec.name} className="flex flex-col gap-1">
                <label className="flex items-center gap-2 text-body">
                  <input
                    id={`${base}-${spec.name}`}
                    type="checkbox"
                    checked={form[spec.name] === true}
                    disabled={!canSave}
                    aria-describedby={`${base}-${spec.name}-help`}
                    onChange={(event) => set(spec.name, event.target.checked)}
                    className="size-4 accent-brand"
                  />
                  {spec.label}
                </label>
                {note(spec)}
              </div>
            ) : (
              <div key={spec.name} className="flex flex-col gap-1 sm:max-w-md">
                <Label htmlFor={`${base}-${spec.name}`}>{spec.label}</Label>
                <Input
                  id={`${base}-${spec.name}`}
                  disabled={!canSave}
                  inputMode={spec.kind === "steps" ? "text" : "numeric"}
                  autoComplete="off"
                  aria-invalid={errors[spec.name] ? true : undefined}
                  aria-describedby={
                    errors[spec.name] ? `${base}-${spec.name}-error` : `${base}-${spec.name}-help`
                  }
                  value={String(form[spec.name] ?? "")}
                  onChange={(event) => set(spec.name, event.target.value)}
                />
                {note(spec)}
              </div>
            ),
          )}
        </Section>
      ))}
      <SaveBar
        pending={pending}
        canSave={canSave}
        dirty={dirty}
        status={status}
        problem={problem}
        labels={{ save: texts.save, saving: texts.saving, unsavedMark: texts.unsaved }}
      />
    </form>
  );
}
