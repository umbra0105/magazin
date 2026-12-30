"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Label, SaveBar, Section, Select } from "@ecom/ui";
import { saveScheduledReports } from "@/app/(admin)/admin/rapoarte/programate/actions";
import { UnsavedChangesProvider, useDirtyFlag } from "@/components/admin/products/unsaved-changes";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";

const m = getMessages().admin.reports.scheduled;

export interface ScheduledValues {
  salesEnabled: boolean;
  salesFrequency: "weekly" | "monthly";
  salesRecipients: string[];
  lateEnabled: boolean;
  lateRecipients: string[];
}

interface Candidate {
  userId: string;
  name: string;
  email: string;
}

export function ScheduledReportsForm(props: {
  initial: ScheduledValues;
  canSave: boolean;
  salesCandidates: Candidate[];
  lateCandidates: Candidate[];
}) {
  return (
    <UnsavedChangesProvider message={getMessages().admin.products.editor.unsavedConfirm}>
      <Form {...props} />
    </UnsavedChangesProvider>
  );
}

const normalize = (v: ScheduledValues) =>
  JSON.stringify({
    ...v,
    salesRecipients: [...v.salesRecipients].sort(),
    lateRecipients: [...v.lateRecipients].sort(),
  });

function Form({
  initial,
  canSave,
  salesCandidates,
  lateCandidates,
}: {
  initial: ScheduledValues;
  canSave: boolean;
  salesCandidates: Candidate[];
  lateCandidates: Candidate[];
}) {
  const router = useRouter();
  const [saved, setSaved] = useState(initial);
  const [form, setForm] = useState(initial);
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startSave] = useTransition();
  const dirty = normalize(form) !== normalize(saved);
  useDirtyFlag("scheduled-reports", dirty);

  const set = (patch: Partial<ScheduledValues>) => {
    setStatus(null);
    setForm((previous) => ({ ...previous, ...patch }));
  };
  const toggle = (key: "salesRecipients" | "lateRecipients", userId: string, on: boolean) =>
    set({
      [key]: on ? [...form[key], userId] : form[key].filter((id) => id !== userId),
    } as Partial<ScheduledValues>);

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canSave || pending) return;
    setProblem(null);
    setStatus(null);
    startSave(async () => {
      try {
        const result = await saveScheduledReports(form);
        if (result.ok) {
          setSaved(form);
          setStatus(m.saved);
          router.refresh();
        } else {
          setProblem(m.saveFailed);
        }
      } catch {
        setProblem(m.saveFailed);
      }
    });
  };

  const recipients = (
    key: "salesRecipients" | "lateRecipients",
    candidates: Candidate[],
    legend: string,
  ) => {
    const chosenGone = form[key].filter((id) => !candidates.some((c) => c.userId === id));
    return (
      <fieldset className="flex flex-col gap-2">
        <legend className="text-label font-medium">{legend}</legend>
        <p className="text-label text-ink-secondary">{m.recipientsHelp}</p>
        {candidates.length === 0 && <p className="text-body">{m.noRecipientEligible}</p>}
        <ul className="flex flex-col gap-1">
          {candidates.map((candidate) => (
            <li key={candidate.userId}>
              <label className="flex min-h-11 items-center gap-3">
                <input
                  type="checkbox"
                  checked={form[key].includes(candidate.userId)}
                  disabled={!canSave}
                  onChange={(event) => toggle(key, candidate.userId, event.target.checked)}
                  className="size-5"
                />
                <span>{m.recipientLabel(candidate.name, candidate.email)}</span>
              </label>
            </li>
          ))}
          {chosenGone.map((id) => (
            <li key={id}>
              <label className="flex min-h-11 items-center gap-3 text-ink-secondary">
                <input
                  type="checkbox"
                  checked
                  disabled={!canSave}
                  onChange={() => toggle(key, id, false)}
                  className="size-5"
                />
                <span>{m.ineligible}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
    );
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6" data-scheduled-reports>
      <UntilActive>
        <Section collapsible id="sales" title={m.sales.title}>
          <p className="text-label text-ink-secondary">{m.sales.help}</p>
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={form.salesEnabled}
              disabled={!canSave}
              onChange={(event) => set({ salesEnabled: event.target.checked })}
              className="size-5"
            />
            <span>{m.enabled}</span>
          </label>
          <div className="flex max-w-xs flex-col gap-1.5">
            <Label htmlFor="sales-frequency">{m.frequency}</Label>
            <Select
              id="sales-frequency"
              value={form.salesFrequency}
              disabled={!canSave}
              onChange={(event) =>
                set({ salesFrequency: event.target.value === "monthly" ? "monthly" : "weekly" })
              }
            >
              <option value="weekly">{m.frequencies.weekly}</option>
              <option value="monthly">{m.frequencies.monthly}</option>
            </Select>
          </div>
          {recipients("salesRecipients", salesCandidates, m.recipients)}
        </Section>
        <Section collapsible id="late" title={m.late.title}>
          <p className="text-label text-ink-secondary">{m.late.help}</p>
          <label className="flex min-h-11 items-center gap-3">
            <input
              type="checkbox"
              checked={form.lateEnabled}
              disabled={!canSave}
              onChange={(event) => set({ lateEnabled: event.target.checked })}
              className="size-5"
            />
            <span>{m.enabled}</span>
          </label>
          {recipients("lateRecipients", lateCandidates, m.recipients)}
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
