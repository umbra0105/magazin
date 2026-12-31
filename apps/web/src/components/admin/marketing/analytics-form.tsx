"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Input, Label, SaveBar, Section } from "@ecom/ui";
import { saveMeasurementIdAction } from "@/app/(admin)/admin/marketing/analytics/actions";
import { UnsavedChangesProvider, useDirtyFlag } from "@/components/admin/products/unsaved-changes";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";

const m = getMessages().admin.analytics;

/**
 * Formularul ID-ului de măsurare GA4 (docs/17 §13e). Fără validare nativă a browserului: eroarea e a noastră, în română, cu focus
 * pe câmp. Serverul validează oricum forma (`G-XXXXXXXXXX`). Fără drept de scriere, câmpul e dezactivat.
 */
export function AnalyticsForm({ initial, canSave }: { initial: string; canSave: boolean }) {
  return (
    <UnsavedChangesProvider message={getMessages().admin.products.editor.unsavedConfirm}>
      <Form initial={initial} canSave={canSave} />
    </UnsavedChangesProvider>
  );
}

function Form({ initial, canSave }: { initial: string; canSave: boolean }) {
  const router = useRouter();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [saved, setSaved] = useState(initial);
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startSave] = useTransition();
  const [focusTick, setFocusTick] = useState(0);

  const dirty = value.trim() !== saved;
  useDirtyFlag("analytics-settings", dirty);
  useEffect(() => {
    if (focusTick > 0) input.current?.focus();
  }, [focusTick]);

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSave || pending) return;
    setError(null);
    setProblem(null);
    setStatus(null);
    startSave(async () => {
      try {
        const result = await saveMeasurementIdAction({ measurementId: value });
        if (result.ok) {
          setSaved(value.trim());
          setValue(value.trim());
          setStatus(m.saved);
          router.refresh();
        } else {
          setError(m.invalid);
          setProblem(m.fixErrors);
          setFocusTick((tick) => tick + 1);
        }
      } catch {
        setProblem(m.error);
      }
    });
  };

  return (
    <form
      noValidate
      onSubmit={onSubmit}
      className="flex max-w-3xl flex-col gap-8"
      data-analytics-form
    >
      <UntilActive>
        <Section collapsible id="analytics-ga4" title={m.section}>
          <div className="flex flex-col gap-1 sm:max-w-md">
            <Label htmlFor={`${id}-id`}>{m.field}</Label>
            <Input
              ref={input}
              id={`${id}-id`}
              disabled={!canSave}
              autoComplete="off"
              spellCheck={false}
              placeholder={m.placeholder}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${id}-error` : `${id}-help`}
              value={value}
              onChange={(event) => {
                setStatus(null);
                setValue(event.target.value);
              }}
            />
            {error ? (
              <p id={`${id}-error`} role="alert" className="text-label text-tone-problem-fg">
                {error}
              </p>
            ) : (
              <p id={`${id}-help`} className="text-label text-ink-secondary">
                {m.help}
              </p>
            )}
          </div>
        </Section>
        <SaveBar
          pending={pending}
          canSave={canSave}
          dirty={dirty}
          status={status}
          problem={problem}
          labels={{ save: m.save, saving: m.saving, unsavedMark: m.unsaved }}
        />
      </UntilActive>
    </form>
  );
}
