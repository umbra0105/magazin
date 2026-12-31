"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { Button, Input, Label, SaveBar, Select } from "@ecom/ui";
import type { FaqStatus } from "@ecom/core";
import {
  createFaq,
  deleteFaq,
  saveFaq,
} from "@/app/(admin)/admin/continut/intrebari-frecvente/actions";
import { ConfirmDialog } from "@/components/admin/content/confirm-dialog";
import { FieldError, errorProps, focusFirstError } from "@/components/admin/content/field-error";
import { TextBlockEditor } from "@/components/admin/content/text-block-editor";
import { UnsavedChangesProvider, useDirtyFlag } from "@/components/admin/products/unsaved-changes";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";

const all = getMessages().admin.faq;
const m = all.editor;
const common = getMessages().admin.content.editor;

const LIST = "/admin/continut/intrebari-frecvente";

export interface FaqValues {
  question: string;
  answer: string;
  categoryId: string | null;
  status: FaqStatus;
}

export interface FaqEditorProps {
  /** `null` = întrebare nouă. */
  id: string | null;
  initial: FaqValues;
  categories: readonly { id: string; name: string }[];
  canWrite: boolean;
}

export function FaqEditor(props: FaqEditorProps) {
  return (
    <UnsavedChangesProvider message={m.leaveWarning}>
      <Editor {...props} />
    </UnsavedChangesProvider>
  );
}

function Editor({ id, initial, categories, canWrite }: FaqEditorProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [pending, startTransition] = useTransition();
  const current = JSON.stringify(values);
  const dirty = current !== saved;
  useDirtyFlag("faq", dirty);

  const patch = (change: Partial<FaqValues>) => setValues((before) => ({ ...before, ...change }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    setMessage(null);
    startTransition(async () => {
      try {
        const result = id ? await saveFaq({ id, ...values }) : await createFaq(values);
        if (!result.ok) {
          setErrors(result.fields ?? {});
          setProblem(result.message ?? all.errors.generic);
          focusFirstError(formRef.current);
          return;
        }
        setErrors({});
        setSaved(current);
        if (!id) return router.push(LIST);
        setMessage(m.saved);
        router.refresh();
      } catch {
        setProblem(all.errors.generic);
      }
    });
  };

  const remove = () => {
    setDeleting(false);
    if (!id) return;
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await deleteFaq({ id });
        if (!result.ok) return setProblem(result.message ?? all.errors.generic);
        setSaved(current);
        router.push(LIST);
      } catch {
        setProblem(all.errors.generic);
      }
    });
  };

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link
          href={LIST}
          className="w-fit rounded text-body text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {m.back}
        </Link>
        <h1 className="text-title">{id ? m.editTitle : m.createTitle}</h1>
        {!canWrite ? (
          <p className="rounded-lg bg-surface-subtle p-3 text-body">{all.readOnly}</p>
        ) : null}
        {id && canWrite ? (
          <Button
            type="button"
            variant="destructive"
            className="w-fit"
            disabled={pending}
            onClick={() => setDeleting(true)}
          >
            {m.delete}
          </Button>
        ) : null}
      </header>

      <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-6">
        <UntilActive>
          <fieldset disabled={!canWrite} className="flex min-w-0 flex-col gap-4">
            <div className="flex flex-col gap-1">
              <Label htmlFor="faq-question">{m.question}</Label>
              <Input
                id="faq-question"
                value={values.question}
                maxLength={300}
                autoComplete="off"
                onChange={(event) => patch({ question: event.target.value })}
                {...errorProps(errors, "question")}
              />
              <FieldError errors={errors} path="question" />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor="faq-category">{m.category}</Label>
                <Select
                  id="faq-category"
                  value={values.categoryId ?? ""}
                  onChange={(event) => patch({ categoryId: event.target.value || null })}
                  {...errorProps(errors, "categoryId")}
                >
                  <option value="">{all.noCategory}</option>
                  {categories.map((category) => (
                    <option key={category.id} value={category.id}>
                      {category.name}
                    </option>
                  ))}
                </Select>
                <FieldError errors={errors} path="categoryId" />
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor="faq-status">{m.state}</Label>
                <Select
                  id="faq-status"
                  value={values.status}
                  onChange={(event) => patch({ status: event.target.value as FaqStatus })}
                  {...errorProps(errors, "status", "faq-status-help")}
                >
                  <option value="draft">{all.status.draft}</option>
                  <option value="published">{all.status.published}</option>
                </Select>
                <p id="faq-status-help" className="text-label text-ink-secondary">
                  {m.stateHelp}
                </p>
                <FieldError errors={errors} path="status" />
              </div>
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-label text-ink-secondary">{m.answer}</span>
              <TextBlockEditor
                id="faq-answer"
                label={m.answer}
                initialHtml={initial.answer}
                editable={canWrite}
                invalid={errors["answer"] !== undefined}
                describedBy={errors["answer"] ? "faq-answer-error" : undefined}
                onChange={(answer) => patch({ answer })}
              />
              {errors["answer"] ? (
                <p
                  id="faq-answer-error"
                  data-field-error="answer"
                  className="text-label text-tone-problem-fg"
                >
                  {errors["answer"]}
                </p>
              ) : null}
            </div>
          </fieldset>
          <SaveBar
            pending={pending}
            canSave={canWrite}
            dirty={dirty}
            status={message}
            problem={problem}
            labels={{ save: id ? m.save : m.create, saving: m.saving, unsavedMark: m.unsavedMark }}
          />
        </UntilActive>
      </form>

      <ConfirmDialog
        open={deleting}
        title={all.deleteTitle}
        text={all.deleteText(initial.question)}
        confirmLabel={all.deleteConfirm}
        cancelLabel={common.cancel}
        closeLabel={common.close}
        onClose={() => setDeleting(false)}
        onConfirm={remove}
      />
    </div>
  );
}
