"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState, useTransition } from "react";
import { Input, Label, SaveBar, Section, Select, Textarea } from "@ecom/ui";
import { saveReviewSettings } from "@/app/(admin)/admin/marketing/recenzii/actions";
import { UnsavedChangesProvider, useDirtyFlag } from "@/components/admin/products/unsaved-changes";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";

const m = getMessages().admin.reviews.settings;
const NUMBER_FIELDS = [
  "pageSize",
  "minCountToShow",
  "bodyMinLength",
  "bodyMaxLength",
  "maxPerCustomerPerDay",
  "maxPerIpPerHour",
  "requestDelayDays",
  "requestMaxAgeDays",
  "unsubscribeValidDays",
] as const;
type NumberField = (typeof NUMBER_FIELDS)[number];

export interface ReviewSettingsValues {
  pageSize: string;
  minCountToShow: string;
  defaultDisplayName: "initial" | "anonymous";
  bodyMinLength: string;
  bodyMaxLength: string;
  maxPerCustomerPerDay: string;
  maxPerIpPerHour: string;
  requestsEnabled: boolean;
  requestDelayDays: string;
  requestMaxAgeDays: string;
  unsubscribeValidDays: string;
  infoText: string;
}

/** Limitele fiecărui câmp numeric, aceleași ca în registrul de setări (serverul le validează oricum, cu schema din registru). */
const LIMITS: Record<NumberField, [number, number]> = {
  pageSize: [1, 50],
  minCountToShow: [1, 50],
  bodyMinLength: [1, 500],
  bodyMaxLength: [50, 5_000],
  maxPerCustomerPerDay: [1, 100],
  maxPerIpPerHour: [1, 1_000],
  requestDelayDays: [0, 60],
  requestMaxAgeDays: [1, 120],
  unsubscribeValidDays: [30, 1_095],
};

export function ReviewsSettingsForm(props: { initial: ReviewSettingsValues; canSave: boolean }) {
  return (
    <UnsavedChangesProvider message={getMessages().admin.products.editor.unsavedConfirm}>
      <Form {...props} />
    </UnsavedChangesProvider>
  );
}

const normalize = (v: ReviewSettingsValues) =>
  JSON.stringify({ ...v, infoText: v.infoText.trim() });

function Form({ initial, canSave }: { initial: ReviewSettingsValues; canSave: boolean }) {
  const router = useRouter();
  const base = useId();
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startSave] = useTransition();
  const [focus, setFocus] = useState<{ field: string; tick: number } | null>(null);

  const dirty = normalize(form) !== normalize(saved);
  useDirtyFlag("review-settings", dirty);
  useEffect(() => {
    if (focus) document.getElementById(`${base}-${focus.field}`)?.focus();
  }, [focus, base]);

  const set = (patch: Partial<ReviewSettingsValues>) => {
    setStatus(null);
    setForm((previous) => ({ ...previous, ...patch }));
  };

  const failWith = (found: Record<string, string>) => {
    setErrors(found);
    setProblem(m.fixErrors);
    const first = Object.keys(found)[0];
    if (first) setFocus((previous) => ({ field: first, tick: (previous?.tick ?? 0) + 1 }));
  };

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSave || pending) return;
    setProblem(null);
    setStatus(null);
    const found: Record<string, string> = {};
    const numbers = {} as Record<NumberField, number>;
    for (const name of NUMBER_FIELDS) {
      const raw = form[name].trim();
      const value = Number(raw);
      const [min, max] = LIMITS[name];
      if (raw === "" || !Number.isInteger(value) || value < min || value > max) {
        found[name] = m.invalid;
      } else numbers[name] = value;
    }
    if (
      !found["bodyMinLength"] &&
      !found["bodyMaxLength"] &&
      numbers.bodyMinLength > numbers.bodyMaxLength
    ) {
      found["bodyMinLength"] = m.crossError;
    }
    if (
      !found["requestDelayDays"] &&
      !found["requestMaxAgeDays"] &&
      numbers.requestMaxAgeDays < numbers.requestDelayDays
    ) {
      found["requestMaxAgeDays"] = m.crossError;
    }
    if (Object.keys(found).length > 0) return failWith(found);
    setErrors({});
    startSave(async () => {
      try {
        const result = await saveReviewSettings({
          ...numbers,
          defaultDisplayName: form.defaultDisplayName,
          requestsEnabled: form.requestsEnabled,
          infoText: form.infoText,
        });
        if (result.ok) {
          setSaved(form);
          setStatus(m.saved);
          router.refresh();
        } else {
          const mapped: Record<string, string> = {};
          for (const [key, code] of Object.entries(result.errors)) {
            mapped[key] = code === "cross" ? m.crossError : m.invalid;
          }
          failWith(mapped);
        }
      } catch {
        setProblem(m.error);
      }
    });
  };

  const fieldProps = (name: string) => ({
    id: `${base}-${name}`,
    disabled: !canSave,
    "aria-invalid": errors[name] ? (true as const) : undefined,
    "aria-describedby": errors[name] ? `${base}-${name}-error` : `${base}-${name}-help`,
  });
  const note = (name: string, help?: string) =>
    errors[name] ? (
      <p id={`${base}-${name}-error`} role="alert" className="text-label text-tone-problem-fg">
        {errors[name]}
      </p>
    ) : (
      <p id={`${base}-${name}-help`} className="text-label text-ink-secondary">
        {help ?? ""}
      </p>
    );
  const numberField = (name: NumberField, help?: string) => (
    <div className="flex flex-col gap-1 sm:max-w-xs">
      <Label htmlFor={`${base}-${name}`}>{m.fields[name]}</Label>
      <Input
        {...fieldProps(name)}
        inputMode="numeric"
        autoComplete="off"
        value={form[name]}
        onChange={(event) => set({ [name]: event.target.value })}
      />
      {note(name, help)}
    </div>
  );

  return (
    <form noValidate onSubmit={onSubmit} className="flex max-w-3xl flex-col gap-8">
      <UntilActive>
        <Section collapsible id="reviews-display" title={m.sections.display}>
          {numberField("pageSize")}
          {numberField("minCountToShow", m.help.minCountToShow)}
          <div className="flex flex-col gap-1 sm:max-w-sm">
            <Label htmlFor={`${base}-defaultDisplayName`}>{m.fields.defaultDisplayName}</Label>
            <Select
              {...fieldProps("defaultDisplayName")}
              value={form.defaultDisplayName}
              onChange={(event) =>
                set({
                  defaultDisplayName: event.target.value === "anonymous" ? "anonymous" : "initial",
                })
              }
            >
              <option value="initial">{m.displayChoices.initial}</option>
              <option value="anonymous">{m.displayChoices.anonymous}</option>
            </Select>
            {note("defaultDisplayName")}
          </div>
        </Section>
        <Section collapsible id="reviews-writing" title={m.sections.writing}>
          {numberField("bodyMinLength")}
          {numberField("bodyMaxLength")}
          {numberField("maxPerCustomerPerDay")}
          {numberField("maxPerIpPerHour")}
        </Section>
        <Section collapsible id="reviews-requests" title={m.sections.requests}>
          <label className="flex items-center gap-2 text-body">
            <input
              type="checkbox"
              checked={form.requestsEnabled}
              disabled={!canSave}
              onChange={(event) => set({ requestsEnabled: event.target.checked })}
              className="size-4 accent-brand"
            />
            {m.fields.requestsEnabled}
          </label>
          {numberField("requestDelayDays", m.help.requestDelayDays)}
          {numberField("requestMaxAgeDays", m.help.requestMaxAgeDays)}
          {numberField("unsubscribeValidDays", m.help.unsubscribeValidDays)}
        </Section>
        <Section collapsible id="reviews-info" title={m.sections.info}>
          <div className="flex flex-col gap-1">
            <Label htmlFor={`${base}-infoText`}>{m.fields.infoText}</Label>
            <Textarea
              {...fieldProps("infoText")}
              rows={6}
              maxLength={1_500}
              value={form.infoText}
              onChange={(event) => set({ infoText: event.target.value })}
            />
            {note("infoText", m.help.infoText)}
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
