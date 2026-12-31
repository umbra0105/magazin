"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { Input, Label, SaveBar, Section, Textarea } from "@ecom/ui";
import { saveSecurity } from "@/app/(admin)/admin/setari/securitate/actions";
import { UnsavedChangesProvider, useDirtyFlag } from "@/components/admin/products/unsaved-changes";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";

const m = getMessages().admin.security;

interface Field {
  key: string;
  kind: "boolean" | "integer" | "megabytes" | "hosts";
  min: number;
  max: number;
  value: string | boolean;
}

interface SectionData {
  id: keyof typeof m.sections;
  fields: Field[];
}

type Values = Record<string, string | boolean>;
type Errors = Record<string, { min: number; max: number; invalid?: string[] } | undefined>;

export function SecurityForm({ sections }: { sections: SectionData[] }) {
  return (
    <UnsavedChangesProvider message={getMessages().admin.products.editor.unsavedConfirm}>
      <Form sections={sections} />
    </UnsavedChangesProvider>
  );
}

const valuesOf = (sections: SectionData[]): Values =>
  Object.fromEntries(
    sections.flatMap((section) => section.fields.map((field) => [field.key, field.value])),
  );

function Form({ sections }: { sections: SectionData[] }) {
  const router = useRouter();
  const base = useId();
  const [saved, setSaved] = useState(() => valuesOf(sections));
  const [form, setForm] = useState(saved);
  const [errors, setErrors] = useState<Errors>({});
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startSave] = useTransition();
  const [focusTick, setFocusTick] = useState(0);
  const inputs = useRef(new Map<string, HTMLInputElement | HTMLTextAreaElement>());

  const keys = Object.keys(saved);
  const dirty = keys.some((key) => form[key] !== saved[key]);
  useDirtyFlag("security", dirty);
  // focus pe primul câmp greșit, în ordinea din ecran
  useEffect(() => {
    if (focusTick === 0) return;
    const first = Object.keys(saved).find((key) => errors[key]);
    const element = first ? inputs.current.get(first) : undefined;
    element?.focus({ preventScroll: true });
    // la mijlocul ecranului: bara de salvare fixă de jos ar acoperi un câmp adus doar cât să se vadă
    element?.scrollIntoView({ block: "center" });
  }, [focusTick]);

  const change = (key: string, value: string | boolean) => {
    setStatus(null);
    setForm((current) => ({ ...current, [key]: value }));
  };

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    setProblem(null);
    setStatus(null);
    startSave(async () => {
      try {
        const result = await saveSecurity(form);
        if (result.ok) {
          setErrors({});
          setSaved(form);
          setStatus(result.changed > 0 ? m.saved : m.nothingChanged);
          router.refresh();
        } else if ("needsTwoFactor" in result) {
          setErrors({});
          setProblem(m.twoFactorFirst);
        } else {
          setErrors(result.errors as Errors);
          setProblem(m.fixErrors);
          setFocusTick((tick) => tick + 1);
        }
      } catch {
        setProblem(m.saveFailed);
      }
    });
  };

  const register = (key: string) => (element: HTMLInputElement | HTMLTextAreaElement | null) => {
    if (element) inputs.current.set(key, element);
    else inputs.current.delete(key);
  };

  return (
    <form noValidate onSubmit={onSubmit} className="flex flex-col gap-8">
      <UntilActive>
        {sections.map((section) => (
          <Section
            collapsible
            key={section.id}
            id={`security-${section.id}`}
            title={m.sections[section.id].title}
            description={m.sections[section.id].description}
          >
            <div className="grid gap-4 sm:grid-cols-2">
              {section.fields.map((field) => {
                const id = `${base}-${field.key}`;
                const error = errors[field.key];
                const hint = m.hints[field.key];
                if (field.kind === "boolean") {
                  return (
                    <div key={field.key} className="flex flex-col gap-1 sm:col-span-2">
                      <label className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          ref={register(field.key)}
                          data-setting={field.key}
                          checked={form[field.key] === true}
                          aria-describedby={hint ? `${id}-help` : undefined}
                          onChange={(event) => change(field.key, event.target.checked)}
                          className="size-4"
                        />
                        <span>{m.fields[field.key]}</span>
                      </label>
                      {hint ? (
                        <p id={`${id}-help`} className="text-label text-ink-secondary">
                          {hint}
                        </p>
                      ) : null}
                    </div>
                  );
                }
                if (field.kind === "hosts") {
                  return (
                    <div key={field.key} className="flex flex-col gap-1.5 sm:col-span-2">
                      <Label htmlFor={id}>{m.fields[field.key]}</Label>
                      <Textarea
                        id={id}
                        ref={register(field.key)}
                        data-setting={field.key}
                        rows={4}
                        spellCheck={false}
                        autoComplete="off"
                        value={String(form[field.key] ?? "")}
                        aria-invalid={error ? true : undefined}
                        aria-describedby={error ? `${id}-error` : `${id}-help`}
                        onChange={(event) => change(field.key, event.target.value)}
                      />
                      {error ? (
                        <p
                          id={`${id}-error`}
                          role="alert"
                          className="text-label text-tone-problem-fg"
                        >
                          {m.invalidHosts(error.invalid, error.max)}
                        </p>
                      ) : (
                        <p id={`${id}-help`} className="text-label text-ink-secondary">
                          {hint}
                        </p>
                      )}
                    </div>
                  );
                }
                return (
                  <div key={field.key} className="flex flex-col gap-1.5">
                    <Label htmlFor={id}>{m.fields[field.key]}</Label>
                    <Input
                      id={id}
                      ref={register(field.key)}
                      data-setting={field.key}
                      inputMode="numeric"
                      autoComplete="off"
                      value={String(form[field.key] ?? "")}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={error ? `${id}-error` : `${id}-help`}
                      onChange={(event) => change(field.key, event.target.value)}
                    />
                    {error ? (
                      <p
                        id={`${id}-error`}
                        role="alert"
                        className="text-label text-tone-problem-fg"
                      >
                        {m.invalid(error.min, error.max)}
                      </p>
                    ) : (
                      <p id={`${id}-help`} className="text-label text-ink-secondary">
                        {m.range(field.min, field.max)}
                        {hint ? ` ${hint}` : ""}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </Section>
        ))}
        <SaveBar
          pending={pending}
          canSave
          dirty={dirty}
          status={status}
          problem={problem}
          labels={{ save: m.save, saving: m.saving, unsavedMark: m.unsaved }}
        />
      </UntilActive>
    </form>
  );
}
