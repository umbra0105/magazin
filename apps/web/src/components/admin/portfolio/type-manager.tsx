"use client";

import { ArrowDown, ArrowUp, Pencil, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import {
  Button,
  Dialog,
  EmptyState,
  Input,
  Label,
  RowHeader,
  TBody,
  THead,
  Table,
  Td,
  Th,
  Tr,
} from "@ecom/ui";
import type { PortfolioTypeItem } from "@ecom/core";
import {
  createPortfolioType,
  deletePortfolioType,
  movePortfolioType,
  renamePortfolioType,
} from "@/app/(admin)/admin/continut/lucrari/actions";
import { adminPortal } from "@/components/admin/content/admin-portal";
import { ConfirmDialog } from "@/components/admin/content/confirm-dialog";
import { FieldError, errorProps, focusFirstError } from "@/components/admin/content/field-error";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";

const all = getMessages().admin.portfolio;
const m = all.type;
const common = getMessages().admin.content.editor;

type Outcome = { ok: true } | { ok: false; message?: string };

export function TypeManager({
  rows,
  canWrite,
}: {
  rows: readonly PortfolioTypeItem[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<PortfolioTypeItem | "new" | null>(null);
  const [deleting, setDeleting] = useState<PortfolioTypeItem | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: () => Promise<Outcome>) => {
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) return setProblem(result.message ?? all.errors.generic);
        router.refresh();
      } catch {
        setProblem(all.errors.generic);
      }
    });
  };

  const newButton = <Button onClick={() => setEditing("new")}>{m.newButton}</Button>;

  return (
    <div className="flex flex-col gap-4">
      {problem ? (
        <p
          role="alert"
          data-problem
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {problem}
        </p>
      ) : null}
      {rows.length === 0 ? (
        <EmptyState
          title={m.empty.title}
          description={m.empty.description}
          {...(canWrite && { action: newButton })}
        />
      ) : (
        <>
          {canWrite ? <div className="flex justify-end">{newButton}</div> : null}
          <Table stacked="rows" aria-label={m.listLabel}>
            <THead>
              <Tr>
                <Th>{m.columns.name}</Th>
                <Th>{m.columns.works}</Th>
                {canWrite ? <Th numeric>{m.columns.actions}</Th> : null}
              </Tr>
            </THead>
            <TBody>
              {rows.map((row, index) => (
                <Tr key={row.id} data-type-row={row.name}>
                  <RowHeader stack="title">
                    <span className="block break-words font-medium">{row.name}</span>
                  </RowHeader>
                  <Td className="whitespace-nowrap">{m.count(row.workCount)}</Td>
                  {canWrite ? (
                    <Td stack="end" className="relative z-10" data-cell="actions">
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={pending || index === 0}
                          aria-label={all.moveUp(row.name)}
                          title={all.moveUpShort}
                          onClick={() =>
                            run(() => movePortfolioType({ id: row.id, direction: "up" }))
                          }
                        >
                          <ArrowUp aria-hidden="true" className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={pending || index === rows.length - 1}
                          aria-label={all.moveDown(row.name)}
                          title={all.moveDownShort}
                          onClick={() =>
                            run(() => movePortfolioType({ id: row.id, direction: "down" }))
                          }
                        >
                          <ArrowDown aria-hidden="true" className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={pending}
                          aria-label={m.edit(row.name)}
                          title={m.editShort}
                          onClick={() => setEditing(row)}
                        >
                          <Pencil aria-hidden="true" className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={pending}
                          aria-label={m.delete(row.name)}
                          title={m.deleteShort}
                          onClick={() => setDeleting(row)}
                        >
                          <Trash2 aria-hidden="true" className="size-4" />
                        </Button>
                      </div>
                    </Td>
                  ) : null}
                </Tr>
              ))}
            </TBody>
          </Table>
        </>
      )}
      {editing ? (
        <TypeDialog
          type={editing === "new" ? null : editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            router.refresh();
          }}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        title={m.deleteTitle}
        text={deleting ? m.deleteText(deleting.name) : ""}
        confirmLabel={m.deleteConfirm}
        cancelLabel={common.cancel}
        closeLabel={common.close}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          const row = deleting;
          setDeleting(null);
          if (row) run(() => deletePortfolioType({ id: row.id }));
        }}
      />
    </div>
  );
}

function TypeDialog({
  type,
  onClose,
  onDone,
}: {
  type: PortfolioTypeItem | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [name, setName] = useState(type?.name ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    startTransition(async () => {
      try {
        const result = type
          ? await renamePortfolioType({ id: type.id, name })
          : await createPortfolioType({ name });
        if (result.ok) return onDone();
        const fields =
          result.fields ??
          (result.code === "CMS_PORTFOLIO_TYPE_NAME_TAKEN" ? { name: result.message ?? "" } : {});
        setErrors(fields);
        if (Object.keys(fields).length === 0) setProblem(result.message ?? all.errors.generic);
        focusFirstError(formRef.current);
      } catch {
        setProblem(all.errors.generic);
      }
    });
  };

  return adminPortal(
    <Dialog
      open
      onClose={onClose}
      title={type ? m.editTitle : m.createTitle}
      closeLabel={common.close}
      className="max-w-lg"
    >
      <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-3">
        <UntilActive>
          <div className="flex flex-col gap-1">
            <Label htmlFor="type-name">{m.name}</Label>
            <Input
              id="type-name"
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
              {type ? m.save : m.create}
            </Button>
          </div>
        </UntilActive>
      </form>
    </Dialog>,
  );
}
