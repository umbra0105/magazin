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
  Textarea,
  Th,
  Tr,
} from "@ecom/ui";
import type { BlogCategoryItem } from "@ecom/core";
import {
  createBlogCategory,
  deleteBlogCategory,
  moveBlogCategory,
  saveBlogCategory,
} from "@/app/(admin)/admin/continut/blog/actions";
import { adminPortal } from "@/components/admin/content/admin-portal";
import { ConfirmDialog } from "@/components/admin/content/confirm-dialog";
import { FieldError, errorProps, focusFirstError } from "@/components/admin/content/field-error";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";

const all = getMessages().admin.blog;
const m = all.category;
const common = getMessages().admin.content.editor;

type Outcome = { ok: true } | { ok: false; message?: string };

export function CategoryManager({
  rows,
  canWrite,
}: {
  rows: readonly BlogCategoryItem[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [editing, setEditing] = useState<BlogCategoryItem | "new" | null>(null);
  const [deleting, setDeleting] = useState<BlogCategoryItem | null>(null);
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
                <Th>{m.columns.posts}</Th>
                <Th priority="secondary">{m.columns.address}</Th>
                {canWrite ? <Th numeric>{m.columns.actions}</Th> : null}
              </Tr>
            </THead>
            <TBody>
              {rows.map((row, index) => (
                <Tr key={row.id} data-category-row={row.name}>
                  <RowHeader stack="title">
                    <span className="block break-words font-medium">{row.name}</span>
                  </RowHeader>
                  <Td className="whitespace-nowrap">{m.count(row.postCount)}</Td>
                  <Td priority="secondary" className="max-w-60">
                    <span className="block truncate" title={`/blog/categorie/${row.slug}`}>
                      /blog/categorie/{row.slug}
                    </span>
                  </Td>
                  {canWrite ? (
                    <Td stack="end" className="relative z-10" data-cell="actions">
                      <div className="flex flex-wrap justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={pending || index === 0}
                          aria-label={m.moveUp(row.name)}
                          title={m.moveUpShort}
                          onClick={() =>
                            run(() => moveBlogCategory({ id: row.id, direction: "up" }))
                          }
                        >
                          <ArrowUp aria-hidden="true" className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={pending || index === rows.length - 1}
                          aria-label={m.moveDown(row.name)}
                          title={m.moveDownShort}
                          onClick={() =>
                            run(() => moveBlogCategory({ id: row.id, direction: "down" }))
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
        title={m.deleteTitle}
        text={deleting ? m.deleteText(deleting.name) : ""}
        confirmLabel={m.deleteConfirm}
        cancelLabel={common.cancel}
        closeLabel={common.close}
        onClose={() => setDeleting(null)}
        onConfirm={() => {
          const row = deleting;
          setDeleting(null);
          if (row) run(() => deleteBlogCategory({ id: row.id }));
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
  category: BlogCategoryItem | null;
  onClose: () => void;
  onDone: () => void;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState({
    name: category?.name ?? "",
    slug: category?.slug ?? "",
    description: category?.description ?? "",
    seoTitle: category?.seoTitle ?? "",
    seoDescription: category?.seoDescription ?? "",
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setProblem(null);
    startTransition(async () => {
      try {
        const result = category
          ? await saveBlogCategory({ id: category.id, ...values })
          : await createBlogCategory(values);
        if (result.ok) return onDone();
        const fields =
          result.fields ??
          (result.code === "CMS_BLOG_SLUG_TAKEN" ? { slug: result.message ?? "" } : {});
        setErrors(fields);
        if (Object.keys(fields).length === 0) setProblem(result.message ?? all.errors.generic);
        focusFirstError(formRef.current);
      } catch {
        setProblem(all.errors.generic);
      }
    });
  };

  const input = (name: "name" | "slug" | "seoTitle", label: string, max: number, help?: string) => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`category-${name}`}>{label}</Label>
      <Input
        id={`category-${name}`}
        value={values[name]}
        maxLength={max}
        autoComplete="off"
        onChange={(event) => setValues({ ...values, [name]: event.target.value })}
        {...errorProps(errors, name, help ? `category-${name}-help` : undefined)}
      />
      {help ? (
        <p id={`category-${name}-help`} className="text-label text-ink-secondary">
          {help}
        </p>
      ) : null}
      <FieldError errors={errors} path={name} />
    </div>
  );

  const area = (name: "description" | "seoDescription", label: string) => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`category-${name}`}>{label}</Label>
      <Textarea
        id={`category-${name}`}
        rows={2}
        maxLength={500}
        value={values[name]}
        onChange={(event) => setValues({ ...values, [name]: event.target.value })}
        {...errorProps(errors, name)}
      />
      <FieldError errors={errors} path={name} />
    </div>
  );

  return adminPortal(
    <Dialog
      open
      onClose={onClose}
      title={category ? m.editTitle : m.createTitle}
      closeLabel={common.close}
      className="max-w-lg"
    >
      <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-3">
        <UntilActive>
          {input("name", m.name, 80)}
          {input("slug", m.slug, 80, m.slugHelp)}
          {area("description", m.descriptionField)}
          {input("seoTitle", m.seoTitle, 200)}
          {area("seoDescription", m.seoDescription)}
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
              {category ? m.save : m.create}
            </Button>
          </div>
        </UntilActive>
      </form>
    </Dialog>,
  );
}
