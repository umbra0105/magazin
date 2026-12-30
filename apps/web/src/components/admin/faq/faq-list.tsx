"use client";

import { ArrowDown, ArrowUp, Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { Badge, Button, Dialog, EmptyState, Input, Label, buttonVariants } from "@ecom/ui";
import type { FaqOverview } from "@ecom/core";
import {
  createFaqCategory,
  deleteFaq,
  deleteFaqCategory,
  moveFaq,
  moveFaqCategory,
  renameFaqCategory,
} from "@/app/(admin)/admin/continut/intrebari-frecvente/actions";
import { adminPortal } from "@/components/admin/content/admin-portal";
import { ConfirmDialog } from "@/components/admin/content/confirm-dialog";
import { FieldError, errorProps, focusFirstError } from "@/components/admin/content/field-error";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";
import { FAQ_STATUS_VARIANT } from "./status";

const m = getMessages().admin.faq;
const common = getMessages().admin.content.editor;

const BASE = "/admin/continut/intrebari-frecvente";

type Outcome = { ok: true } | { ok: false; message?: string };
type Group = FaqOverview["groups"][number];
type Target = { kind: "question" | "category"; id: string; name: string };

/** Întrebările pe categorii (docs/17 §4, 7c): un grup pe categorie, «Fără categorie» ultimul, fără acțiuni de categorie. */
export function FaqList({
  groups,
  canWrite,
}: {
  groups: FaqOverview["groups"];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<{ id: string; name: string } | "new" | null>(null);
  const [deleting, setDeleting] = useState<Target | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const categories = groups.filter((group) => group.id !== null);
  const empty = groups.every((group) => group.id === null && group.items.length === 0);

  const run = (action: () => Promise<Outcome>) => {
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) return setProblem(result.message ?? m.errors.generic);
        router.refresh();
      } catch {
        setProblem(m.errors.generic);
      }
    });
  };

  const icon = (
    label: string,
    title: string,
    disabled: boolean,
    onClick: () => void,
    child: ReactNode,
  ) => (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      disabled={pending || disabled}
      aria-label={label}
      title={title}
      onClick={onClick}
    >
      {child}
    </Button>
  );
  const up = <ArrowUp aria-hidden="true" className="size-4" />;
  const down = <ArrowDown aria-hidden="true" className="size-4" />;
  const trash = <Trash2 aria-hidden="true" className="size-4" />;

  const newQuestion = (
    <Link href={`${BASE}/nou`} className={buttonVariants()}>
      {m.newQuestion}
    </Link>
  );

  const group = (entry: Group) => {
    const name = entry.name ?? m.noCategory;
    const index = categories.findIndex((c) => c.id === entry.id);
    const id = entry.id;
    return (
      <section key={id ?? "none"} data-faq-group={name} className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="min-w-0 break-words text-section">
            {name} <span className="font-normal text-ink-secondary">({entry.items.length})</span>
          </h2>
          {canWrite && id !== null ? (
            <div className="flex gap-1">
              {icon(
                m.category.moveUp(name),
                m.moveUpShort,
                index === 0,
                () => run(() => moveFaqCategory({ id, direction: "up" })),
                up,
              )}
              {icon(
                m.category.moveDown(name),
                m.moveDownShort,
                index === categories.length - 1,
                () => run(() => moveFaqCategory({ id, direction: "down" })),
                down,
              )}
              {icon(
                m.category.rename(name),
                m.category.renameShort,
                false,
                () => setEditing({ id, name }),
                <Pencil aria-hidden="true" className="size-4" />,
              )}
              {icon(
                m.category.delete(name),
                m.deleteShort,
                false,
                () => setDeleting({ kind: "category", id, name }),
                trash,
              )}
            </div>
          ) : null}
        </div>
        {entry.items.length === 0 ? (
          <p className="text-body text-ink-secondary">{m.emptyCategory}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line-subtle">
            {entry.items.map((item, position) => (
              <li
                key={item.id}
                data-faq-row={item.question}
                className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex min-w-0 flex-col items-start gap-1">
                  <Link
                    href={`${BASE}/${item.id}`}
                    className="break-words rounded font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    {item.question}
                  </Link>
                  <Badge variant={FAQ_STATUS_VARIANT[item.status]} data-faq-status>
                    {m.status[item.status]}
                  </Badge>
                </div>
                {canWrite ? (
                  <div className="flex shrink-0 justify-end gap-1">
                    {icon(
                      m.moveUp(item.question),
                      m.moveUpShort,
                      position === 0,
                      () => run(() => moveFaq({ id: item.id, direction: "up" })),
                      up,
                    )}
                    {icon(
                      m.moveDown(item.question),
                      m.moveDownShort,
                      position === entry.items.length - 1,
                      () => run(() => moveFaq({ id: item.id, direction: "down" })),
                      down,
                    )}
                    {icon(
                      m.delete(item.question),
                      m.deleteShort,
                      false,
                      () => setDeleting({ kind: "question", id: item.id, name: item.question }),
                      trash,
                    )}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    );
  };

  const category = deleting?.kind === "category";
  return (
    <div className="flex flex-col gap-6">
      {canWrite ? (
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => setEditing("new")}>
            {m.newCategory}
          </Button>
          {empty ? null : newQuestion}
        </div>
      ) : null}
      {problem ? (
        <p
          role="alert"
          data-problem
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {problem}
        </p>
      ) : null}
      {empty ? (
        <EmptyState
          title={m.empty.title}
          description={m.empty.description}
          {...(canWrite && { action: newQuestion })}
        />
      ) : (
        groups.map(group)
      )}
      {editing ? (
        <CategoryDialog
          category={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        title={category ? m.category.deleteTitle : m.deleteTitle}
        text={
          deleting
            ? category
              ? m.category.deleteText(deleting.name)
              : m.deleteText(deleting.name)
            : ""
        }
        confirmLabel={category ? m.category.deleteConfirm : m.deleteConfirm}
        cancelLabel={common.cancel}
        closeLabel={common.close}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          const target = deleting;
          setDeleting(null);
          if (!target) return;
          run(() =>
            target.kind === "category"
              ? deleteFaqCategory({ id: target.id })
              : deleteFaq({ id: target.id }),
          );
        }}
      />
    </div>
  );
}

function CategoryDialog({
  category,
  onClose,
  onDone,
}: {
  category: { id: string; name: string } | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(category?.name ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    startTransition(async () => {
      try {
        const result = category
          ? await renameFaqCategory({ id: category.id, name })
          : await createFaqCategory({ name });
        if (result.ok) return onDone();
        const fields = result.fields ?? {};
        setErrors(fields);
        if (Object.keys(fields).length === 0) setProblem(result.message ?? m.errors.generic);
        focusFirstError(formRef.current);
      } catch {
        setProblem(m.errors.generic);
      }
    });
  };

  return adminPortal(
    <Dialog
      open
      onClose={onClose}
      title={category ? m.category.renameTitle : m.category.createTitle}
      closeLabel={common.close}
      className="max-w-lg"
    >
      <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-3">
        <UntilActive>
          <div className="flex flex-col gap-1">
            <Label htmlFor="faq-category-name">{m.category.name}</Label>
            <Input
              id="faq-category-name"
              value={name}
              maxLength={80}
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
              {...errorProps(errors, "name")}
            />
            <FieldError errors={errors} path="name" />
          </div>
          {problem ? (
            <p
              role="alert"
              className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
            >
              {problem}
            </p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={onClose}>
              {common.cancel}
            </Button>
            <Button type="submit" disabled={pending}>
              {category ? m.category.save : m.category.create}
            </Button>
          </div>
        </UntilActive>
      </form>
    </Dialog>,
  );
}
