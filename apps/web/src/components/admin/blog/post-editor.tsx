"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent, type KeyboardEvent } from "react";
import { Badge, Button, Dialog, Input, Label, SaveBar, Section, Select, Textarea } from "@ecom/ui";
import { buttonVariants } from "@ecom/ui";
import type { BlogStatus } from "@ecom/core";
import {
  deleteBlogPost,
  publishBlogPost,
  saveBlogPost,
  scheduleBlogPost,
  unpublishBlogPost,
} from "@/app/(admin)/admin/continut/blog/actions";
import { adminPortal } from "@/components/admin/content/admin-portal";
import { ArticleEditor } from "@/components/admin/content/article-editor";
import { ConfirmDialog } from "@/components/admin/content/confirm-dialog";
import { FieldError, errorProps, focusFirstError } from "@/components/admin/content/field-error";
import { ImageField } from "@/components/admin/content/image-field";
import { UnsavedChangesProvider, useDirtyFlag } from "@/components/admin/products/unsaved-changes";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";
import { BLOG_STATUS_VARIANT } from "./status";

const all = getMessages().admin.blog;
const m = all.editor;
const common = getMessages().admin.content.editor;

const LIST = "/admin/continut/blog";

export interface PostValues {
  title: string;
  slug: string;
  excerpt: string;
  content: string;
  categoryId: string | null;
  authorName: string;
  coverMediaId: string | null;
  coverAlt: string;
  seoTitle: string;
  seoDescription: string;
  noindex: boolean;
}

export interface PostEditorProps {
  id: string;
  /** Titlul și adresa salvate (antet și «Vezi în magazin»). */
  saved: { title: string; slug: string };
  status: BlogStatus;
  /** Data publicării sau a programării, în ora magazinului. */
  date: string;
  initial: PostValues;
  categories: readonly { id: string; name: string }[];
  timeZone: string;
  thumbs: Readonly<Record<string, string>>;
  canWrite: boolean;
  canPickMedia: boolean;
}

export function PostEditor(props: PostEditorProps) {
  return (
    <UnsavedChangesProvider message={m.leaveWarning}>
      <Editor {...props} />
    </UnsavedChangesProvider>
  );
}

type Outcome = { ok: true } | { ok: false; message?: string; fields?: Record<string, string> };

function Editor({
  id,
  saved: stored,
  status,
  date,
  initial,
  categories,
  timeZone,
  thumbs: initialThumbs,
  canWrite,
  canPickMedia,
}: PostEditorProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const [thumbs, setThumbs] = useState(initialThumbs);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"delete" | "unpublish" | "schedule" | null>(null);
  const [publishAt, setPublishAt] = useState("");
  const [pending, startTransition] = useTransition();
  const current = JSON.stringify(values);
  const dirty = current !== saved;
  useDirtyFlag("blog-post", dirty);

  const patch = (change: Partial<PostValues>) => setValues((before) => ({ ...before, ...change }));

  /** O acțiune care salvează sau schimbă starea; `keepsDraft` = ce e pe ecran a ajuns salvat. */
  const run = (action: () => Promise<Outcome>, done: string, keepsDraft: boolean) => {
    setProblem(null);
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          const fields = result.fields ?? {};
          setErrors(fields);
          setProblem(result.message ?? all.errors.generic);
          // eroarea momentului programat stă în dialog; restul închid dialogul, ca să se vadă câmpul
          if (!fields["publishAt"]) {
            setDialog(null);
            focusFirstError(formRef.current);
          }
          return;
        }
        setErrors({});
        setDialog(null);
        if (keepsDraft) setSaved(current);
        setMessage(done);
        router.refresh();
      } catch {
        setProblem(all.errors.generic);
      }
    });
  };

  const draft = () => ({ ...values });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    run(() => saveBlogPost({ id, ...draft() }), m.saved, true);
  };
  const publish = () => run(() => publishBlogPost({ id, ...draft() }), m.published, true);
  const schedule = () =>
    run(() => scheduleBlogPost({ id, publishAt, draft: draft() }), m.scheduled, true);
  const unpublish = () => run(() => unpublishBlogPost({ id }), m.unpublished, false);
  const remove = () => {
    setDialog(null);
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await deleteBlogPost({ id });
        if (!result.ok) return setProblem(result.message ?? all.errors.generic);
        setSaved(current);
        router.push(LIST);
      } catch {
        setProblem(all.errors.generic);
      }
    });
  };

  const onScheduleKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    schedule();
  };

  const input = (
    name: "title" | "slug" | "authorName" | "coverAlt" | "seoTitle",
    label: string,
    max: number,
    help?: string,
  ) => (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={`post-${name}`}>{label}</Label>
      <Input
        id={`post-${name}`}
        value={values[name]}
        maxLength={max}
        autoComplete="off"
        onChange={(event) => patch({ [name]: event.target.value })}
        {...errorProps(errors, name, help ? `post-${name}-help` : undefined)}
      />
      {help ? (
        <p id={`post-${name}-help`} className="text-label text-ink-secondary">
          {help}
        </p>
      ) : null}
      <FieldError errors={errors} path={name} />
    </div>
  );

  const textarea = (name: "excerpt" | "seoDescription", label: string, help?: string) => (
    <div className="flex flex-col gap-1">
      <Label htmlFor={`post-${name}`}>{label}</Label>
      <Textarea
        id={`post-${name}`}
        rows={3}
        maxLength={500}
        value={values[name]}
        onChange={(event) => patch({ [name]: event.target.value })}
        {...errorProps(errors, name, help ? `post-${name}-help` : undefined)}
      />
      {help ? (
        <p id={`post-${name}-help`} className="text-label text-ink-secondary">
          {help}
        </p>
      ) : null}
      <FieldError errors={errors} path={name} />
    </div>
  );

  const note =
    status === "published"
      ? `${m.publishedAt(date)} ${m.publishedNote}`
      : status === "scheduled"
        ? m.scheduledNote(date)
        : null;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link
          href={LIST}
          className="w-fit rounded text-body text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {m.back}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 break-words text-title">{stored.title}</h1>
          <Badge variant={BLOG_STATUS_VARIANT[status]} data-post-status>
            {all.status[status]}
          </Badge>
        </div>
        {note ? <p className="rounded-lg bg-surface-subtle p-3 text-body">{note}</p> : null}
        {!canWrite ? (
          <p className="rounded-lg bg-surface-subtle p-3 text-body">{all.readOnly}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {canWrite && status !== "published" ? (
            <>
              <Button type="button" variant="outline" disabled={pending} onClick={publish}>
                {m.publish}
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => {
                  setErrors({});
                  setPublishAt(status === "scheduled" ? date : "");
                  setDialog("schedule");
                }}
              >
                {m.schedule}
              </Button>
            </>
          ) : null}
          {canWrite && status !== "draft" ? (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setDialog("unpublish")}
            >
              {m.unpublish}
            </Button>
          ) : null}
          {status === "published" ? (
            <a
              href={`/blog/${stored.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "outline" })}
            >
              {m.view}
            </a>
          ) : null}
          {canWrite ? (
            <Button
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={() => setDialog("delete")}
            >
              {m.delete}
            </Button>
          ) : null}
        </div>
      </header>

      <form ref={formRef} onSubmit={submit} noValidate className="flex flex-col gap-6">
        <UntilActive>
          <fieldset disabled={!canWrite} className="flex min-w-0 flex-col gap-4">
            {input("title", m.title, 200)}
            {input("slug", m.slug, 80, m.slugHelp)}
            {textarea("excerpt", m.excerpt, m.excerptHelp)}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor="post-category">{m.category}</Label>
                <Select
                  id="post-category"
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
              {input("authorName", m.author, 120, m.authorHelp)}
            </div>
            <div className="flex flex-col gap-4 rounded-lg bg-surface-subtle p-3">
              <ImageField
                label={m.cover}
                mediaId={values.coverMediaId}
                thumb={values.coverMediaId ? thumbs[values.coverMediaId] : undefined}
                canPick={canPickMedia && canWrite}
                onPick={(mediaId, info) => {
                  patch({ coverMediaId: mediaId });
                  if (!mediaId || !info) return;
                  if (info.thumb) {
                    setThumbs((before) => ({ ...before, [mediaId]: info.thumb as string }));
                  }
                  if (info.alt) {
                    setValues((before) =>
                      before.coverAlt ? before : { ...before, coverAlt: info.alt },
                    );
                  }
                }}
                error={<FieldError errors={errors} path="coverMediaId" />}
                groupProps={errorProps(errors, "coverMediaId")}
              />
              {input("coverAlt", m.coverAlt, 160)}
            </div>
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-label text-ink-secondary">{m.content}</span>
              <ArticleEditor
                id="post-content"
                label={m.content}
                initialHtml={initial.content}
                editable={canWrite}
                invalid={errors["content"] !== undefined}
                describedBy={errors["content"] ? "post-content-error" : undefined}
                canPickMedia={canPickMedia && canWrite}
                onChange={(content) => patch({ content })}
              />
              {errors["content"] ? (
                <p
                  id="post-content-error"
                  data-field-error="content"
                  className="text-label text-tone-problem-fg"
                >
                  {errors["content"]}
                </p>
              ) : null}
            </div>
            <Section collapsible id="post-seo" title={m.seo} description={m.seoHelp}>
              {input("seoTitle", m.seoTitle, 200)}
              {textarea("seoDescription", m.seoDescription)}
              <label className="flex min-h-(--control-h) items-center gap-2 text-body">
                <input
                  type="checkbox"
                  className="size-4 accent-brand"
                  checked={values.noindex}
                  onChange={(event) => patch({ noindex: event.target.checked })}
                />
                {m.noindex}
              </label>
            </Section>
          </fieldset>
          <SaveBar
            pending={pending}
            canSave={canWrite}
            dirty={dirty}
            status={message}
            problem={problem}
            labels={{ save: m.save, saving: m.saving, unsavedMark: m.unsavedMark }}
          />
        </UntilActive>
      </form>

      <ConfirmDialog
        open={dialog === "delete"}
        title={m.deleteTitle}
        text={m.deleteText(stored.title)}
        confirmLabel={m.delete}
        cancelLabel={common.cancel}
        closeLabel={common.close}
        onClose={() => setDialog(null)}
        onConfirm={remove}
      />
      <ConfirmDialog
        open={dialog === "unpublish"}
        title={m.unpublishTitle}
        text={m.unpublishText}
        confirmLabel={m.unpublish}
        cancelLabel={common.cancel}
        closeLabel={common.close}
        onClose={() => setDialog(null)}
        onConfirm={unpublish}
      />
      {dialog === "schedule"
        ? adminPortal(
            <Dialog
              open
              onClose={() => setDialog(null)}
              title={m.scheduleTitle}
              closeLabel={common.close}
              className="max-w-lg"
            >
              <div className="flex flex-col gap-1">
                <Label htmlFor="post-publish-at">{m.scheduleLabel}</Label>
                <Input
                  id="post-publish-at"
                  value={publishAt}
                  maxLength={40}
                  placeholder={m.datePlaceholder}
                  autoComplete="off"
                  onKeyDown={onScheduleKey}
                  onChange={(event) => setPublishAt(event.target.value)}
                  {...errorProps(errors, "publishAt", "post-publish-at-help")}
                />
                <p id="post-publish-at-help" className="text-label text-ink-secondary">
                  {m.scheduleHelp(timeZone)}
                </p>
                <FieldError errors={errors} path="publishAt" />
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setDialog(null)}>
                  {common.cancel}
                </Button>
                <Button type="button" disabled={pending} onClick={schedule}>
                  {m.scheduleConfirm}
                </Button>
              </div>
            </Dialog>,
          )
        : null}
    </div>
  );
}
