"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import {
  Badge,
  Button,
  Input,
  Label,
  SaveBar,
  Section,
  Select,
  Textarea,
  buttonVariants,
} from "@ecom/ui";
import type { PortfolioEditorData, PortfolioGalleryItem } from "@ecom/core";
import {
  deletePortfolioWork,
  publishPortfolioWork,
  savePortfolioWork,
  unpublishPortfolioWork,
} from "@/app/(admin)/admin/continut/lucrari/actions";
import { ConfirmDialog } from "@/components/admin/content/confirm-dialog";
import { FieldError, errorProps, focusFirstError } from "@/components/admin/content/field-error";
import { ImageField } from "@/components/admin/content/image-field";
import { TextBlockEditor } from "@/components/admin/content/text-block-editor";
import { UnsavedChangesProvider, useDirtyFlag } from "@/components/admin/products/unsaved-changes";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";
import { GalleryField } from "./gallery-field";
import { ItemControls } from "./item-controls";
import { movedItem, replacedItem, withoutItem, withoutListErrors } from "./reorder";

const all = getMessages().admin.portfolio;
const m = all.editor;
const common = getMessages().admin.content.editor;

const LIST = "/admin/continut/lucrari";

export type WorkValues = Omit<PortfolioEditorData, "id" | "status">;

export interface WorkEditorProps {
  id: string;
  /** Titlul și adresa salvate (antet, confirmări, «Vezi în magazin»). */
  saved: { title: string; slug: string };
  status: PortfolioEditorData["status"];
  initial: WorkValues;
  types: readonly { id: string; name: string }[];
  pages: readonly { id: string; title: string; published: boolean }[];
  thumbs: Readonly<Record<string, string>>;
  limits: { gallery: number; steps: number; equipment: number; faq: number };
  canWrite: boolean;
  canPickMedia: boolean;
}

export function WorkEditor(props: WorkEditorProps) {
  return (
    <UnsavedChangesProvider message={m.leaveWarning}>
      <Editor {...props} />
    </UnsavedChangesProvider>
  );
}

type Outcome = { ok: true } | { ok: false; message?: string; fields?: Record<string, string> };

type TextName =
  | "title"
  | "slug"
  | "locality"
  | "coverAlt"
  | "beforeAlt"
  | "afterAlt"
  | "duration"
  | "ctaText"
  | "seoTitle";
type RichName = "clientRequest" | "suitedFor" | "costFactors" | "maintenance";
type ImageName = "coverMediaId" | "beforeMediaId" | "afterMediaId";
type ListName = "steps" | "equipment" | "faq" | "gallery";

function Editor({
  id,
  saved: stored,
  status,
  initial,
  types,
  pages,
  thumbs: initialThumbs,
  limits,
  canWrite,
  canPickMedia,
}: WorkEditorProps) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [values, setValues] = useState(initial);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const [thumbs, setThumbs] = useState(initialThumbs);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"delete" | "unpublish" | null>(null);
  const [pending, startTransition] = useTransition();
  const current = JSON.stringify(values);
  const dirty = current !== saved;
  useDirtyFlag("portfolio-work", dirty);

  const patch = (change: Partial<WorkValues>) => setValues((before) => ({ ...before, ...change }));
  const listMoved = (list: ListName) => setErrors((before) => withoutListErrors(before, list));

  /** O acțiune care salvează sau schimbă starea; `keepsDraft` = ce e pe ecran a ajuns salvat. */
  const run = (action: () => Promise<Outcome>, done: string, keepsDraft: boolean) => {
    setProblem(null);
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          setErrors(result.fields ?? {});
          setProblem(result.message ?? all.errors.generic);
          setDialog(null);
          focusFirstError(formRef.current);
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

  const submit = (event: FormEvent) => {
    event.preventDefault();
    run(() => savePortfolioWork({ id, ...values }), m.saved, true);
  };
  const publish = () => run(() => publishPortfolioWork({ id, ...values }), m.published, true);
  const unpublish = () => run(() => unpublishPortfolioWork({ id }), m.unpublished, false);
  const remove = () => {
    setDialog(null);
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await deletePortfolioWork({ id });
        if (!result.ok) return setProblem(result.message ?? all.errors.generic);
        setSaved(current);
        router.push(LIST);
      } catch {
        setProblem(all.errors.generic);
      }
    });
  };

  const input = (name: TextName, label: string, max: number, help?: string) => (
    <div className="flex min-w-0 flex-col gap-1">
      <Label htmlFor={`work-${name}`}>{label}</Label>
      <Input
        id={`work-${name}`}
        value={values[name]}
        maxLength={max}
        autoComplete="off"
        onChange={(event) => patch({ [name]: event.target.value })}
        {...errorProps(errors, name, help ? `work-${name}-help` : undefined)}
      />
      {help ? (
        <p id={`work-${name}-help`} className="text-label text-ink-secondary">
          {help}
        </p>
      ) : null}
      <FieldError errors={errors} path={name} />
    </div>
  );

  const rich = (name: RichName, label: string) => (
    <div className="flex min-w-0 flex-col gap-1" data-rich-field={name}>
      <span className="text-label text-ink-secondary">{label}</span>
      <TextBlockEditor
        id={`work-${name}`}
        label={label}
        initialHtml={initial[name]}
        editable={canWrite}
        invalid={errors[name] !== undefined}
        describedBy={errors[name] ? `err-${name}` : undefined}
        onChange={(html) => patch({ [name]: html })}
      />
      <FieldError errors={errors} path={name} />
    </div>
  );

  const image = (name: ImageName, label: string, alt: "coverAlt" | "beforeAlt" | "afterAlt") => (
    <ImageField
      label={label}
      mediaId={values[name]}
      thumb={values[name] ? thumbs[values[name]] : undefined}
      canPick={canPickMedia && canWrite}
      onPick={(mediaId, info) => {
        patch(mediaId ? { [name]: mediaId } : { [name]: null, [alt]: "" });
        if (!mediaId || !info) return;
        if (info.thumb) setThumbs((before) => ({ ...before, [mediaId]: info.thumb as string }));
        if (info.alt) {
          setValues((before) => (before[alt] ? before : { ...before, [alt]: info.alt }));
        }
      }}
      error={<FieldError errors={errors} path={name} />}
      groupProps={errorProps(errors, name)}
    />
  );

  const addButton = (label: string, list: "steps" | "equipment" | "faq", onAdd: () => void) =>
    values[list].length < limits[list] ? (
      <Button type="button" variant="outline" className="w-fit" onClick={onAdd}>
        {label}
      </Button>
    ) : null;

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
          <Badge variant={status === "published" ? "success" : "neutral"} data-work-status>
            {all.status[status]}
          </Badge>
        </div>
        <p className="rounded-lg bg-surface-subtle p-3 text-body">
          {status === "published" ? m.publishedNote : m.draftNote}
        </p>
        {!canWrite ? (
          <p className="rounded-lg bg-surface-subtle p-3 text-body">{all.readOnly}</p>
        ) : null}
        <div className="flex flex-wrap gap-2">
          {canWrite && status !== "published" ? (
            <Button type="button" variant="outline" disabled={pending} onClick={publish}>
              {m.publish}
            </Button>
          ) : null}
          {canWrite && status === "published" ? (
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => setDialog("unpublish")}
            >
              {m.unpublish}
            </Button>
          ) : null}
          <a
            href={`/admin/previzualizare/lucrari/${id}`}
            target="_blank"
            rel="noopener noreferrer"
            title={m.previewNote}
            className={buttonVariants({ variant: "outline" })}
          >
            {m.preview}
          </a>
          {status === "published" ? (
            <a
              href={`/lucrari/${stored.slug}`}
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
          <fieldset disabled={!canWrite} className="flex min-w-0 flex-col gap-6">
            <Section
              collapsible
              id="work-essentials"
              title={m.essentials}
              description={m.essentialsHelp}
            >
              {input("title", m.title, 200)}
              <div className="grid gap-4 md:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-1">
                  <Label htmlFor="work-type">{m.type}</Label>
                  <Select
                    id="work-type"
                    value={values.typeId ?? ""}
                    onChange={(event) => patch({ typeId: event.target.value || null })}
                    {...errorProps(errors, "typeId")}
                  >
                    <option value="">{all.noType}</option>
                    {types.map((type) => (
                      <option key={type.id} value={type.id}>
                        {type.name}
                      </option>
                    ))}
                  </Select>
                  <FieldError errors={errors} path="typeId" />
                  <Link
                    href={`${LIST}/tipuri`}
                    className="w-fit rounded text-label text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    {m.manageTypes}
                  </Link>
                </div>
                {input("locality", m.locality, 120)}
              </div>
              <div className="flex flex-col gap-4 rounded-lg bg-surface-subtle p-3">
                {image("coverMediaId", m.cover, "coverAlt")}
                {input("coverAlt", m.coverAlt, 160, m.coverAltHelp)}
              </div>
            </Section>

            <Section collapsible id="work-gallery" title={m.gallery} description={m.galleryHelp}>
              <GalleryField
                items={values.gallery}
                thumbs={thumbs}
                max={limits.gallery}
                canPick={canPickMedia && canWrite}
                errors={errors}
                onChange={(
                  update: (before: PortfolioGalleryItem[]) => PortfolioGalleryItem[],
                  moved,
                ) => {
                  setValues((before) => ({ ...before, gallery: update(before.gallery) }));
                  if (moved) listMoved("gallery");
                }}
                onThumbs={(found) => setThumbs((before) => ({ ...before, ...found }))}
              />
            </Section>

            <Section collapsible id="work-story" title={m.story}>
              {rich("clientRequest", m.clientRequest)}

              <fieldset className="flex min-w-0 flex-col gap-3" data-list="steps">
                <legend className="mb-2 text-label text-ink-secondary">{m.steps}</legend>
                {values.steps.map((step, index) => (
                  <div
                    key={index}
                    data-item
                    className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{m.step(index + 1)}</span>
                      <ItemControls
                        what={m.step(index + 1)}
                        index={index}
                        count={values.steps.length}
                        onMove={(step_) => {
                          patch({ steps: movedItem(values.steps, index, step_) });
                          listMoved("steps");
                        }}
                        onRemove={() => {
                          patch({ steps: withoutItem(values.steps, index) });
                          listMoved("steps");
                        }}
                      />
                    </div>
                    <Input
                      aria-label={m.stepTitle(index + 1)}
                      value={step.title}
                      maxLength={160}
                      autoComplete="off"
                      onChange={(event) =>
                        patch({
                          steps: replacedItem(values.steps, index, {
                            ...step,
                            title: event.target.value,
                          }),
                        })
                      }
                      {...errorProps(errors, `steps.${index}.title`)}
                    />
                    <FieldError errors={errors} path={`steps.${index}.title`} />
                    <Textarea
                      aria-label={m.stepText(index + 1)}
                      rows={3}
                      maxLength={2000}
                      value={step.text}
                      onChange={(event) =>
                        patch({
                          steps: replacedItem(values.steps, index, {
                            ...step,
                            text: event.target.value,
                          }),
                        })
                      }
                    />
                  </div>
                ))}
                {addButton(m.stepAdd, "steps", () =>
                  patch({ steps: [...values.steps, { title: "", text: "" }] }),
                )}
              </fieldset>

              <fieldset className="flex min-w-0 flex-col gap-2" data-list="equipment">
                <legend className="mb-2 text-label text-ink-secondary">{m.equipment}</legend>
                {values.equipment.map((item, index) => (
                  <div key={index} data-item className="flex flex-wrap items-center gap-2">
                    <Input
                      className="min-w-0 flex-1 basis-52"
                      aria-label={m.equipmentItem(index + 1)}
                      value={item}
                      maxLength={160}
                      autoComplete="off"
                      onChange={(event) =>
                        patch({
                          equipment: replacedItem(values.equipment, index, event.target.value),
                        })
                      }
                    />
                    <ItemControls
                      what={m.equipmentItem(index + 1)}
                      index={index}
                      count={values.equipment.length}
                      onMove={(step) =>
                        patch({ equipment: movedItem(values.equipment, index, step) })
                      }
                      onRemove={() => patch({ equipment: withoutItem(values.equipment, index) })}
                    />
                  </div>
                ))}
                {addButton(m.equipmentAdd, "equipment", () =>
                  patch({ equipment: [...values.equipment, ""] }),
                )}
              </fieldset>

              {input("duration", m.duration, 120, m.durationHelp)}
            </Section>

            <Section
              collapsible
              id="work-before-after"
              title={m.beforeAfter}
              description={m.beforeAfterHelp}
            >
              <div className="grid gap-4 md:grid-cols-2">
                <div className="flex min-w-0 flex-col gap-3 rounded-lg bg-surface-subtle p-3">
                  {image("beforeMediaId", m.before, "beforeAlt")}
                  {input("beforeAlt", m.beforeAlt, 160)}
                </div>
                <div className="flex min-w-0 flex-col gap-3 rounded-lg bg-surface-subtle p-3">
                  {image("afterMediaId", m.after, "afterAlt")}
                  {input("afterAlt", m.afterAlt, 160)}
                </div>
              </div>
            </Section>

            <Section collapsible id="work-advice" title={m.advice}>
              {rich("suitedFor", m.suitedFor)}
              {rich("costFactors", m.costFactors)}
              {rich("maintenance", m.maintenance)}
            </Section>

            <Section collapsible id="work-faq" title={m.faq}>
              <div className="flex flex-col gap-3" data-list="faq">
                {values.faq.map((item, index) => (
                  <div
                    key={index}
                    data-item
                    className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{m.question(index + 1)}</span>
                      <ItemControls
                        what={m.question(index + 1)}
                        index={index}
                        count={values.faq.length}
                        onMove={(step) => {
                          patch({ faq: movedItem(values.faq, index, step) });
                          listMoved("faq");
                        }}
                        onRemove={() => {
                          patch({ faq: withoutItem(values.faq, index) });
                          listMoved("faq");
                        }}
                      />
                    </div>
                    <Input
                      aria-label={m.question(index + 1)}
                      value={item.question}
                      maxLength={300}
                      autoComplete="off"
                      onChange={(event) =>
                        patch({
                          faq: replacedItem(values.faq, index, {
                            ...item,
                            question: event.target.value,
                          }),
                        })
                      }
                      {...errorProps(errors, `faq.${index}.question`)}
                    />
                    <FieldError errors={errors} path={`faq.${index}.question`} />
                    <Textarea
                      aria-label={m.answer(index + 1)}
                      rows={3}
                      maxLength={2000}
                      value={item.answer}
                      onChange={(event) =>
                        patch({
                          faq: replacedItem(values.faq, index, {
                            ...item,
                            answer: event.target.value,
                          }),
                        })
                      }
                      {...errorProps(errors, `faq.${index}.answer`)}
                    />
                    <FieldError errors={errors} path={`faq.${index}.answer`} />
                  </div>
                ))}
                {addButton(m.faqAdd, "faq", () =>
                  patch({ faq: [...values.faq, { question: "", answer: "" }] }),
                )}
              </div>
            </Section>

            <Section collapsible id="work-cta" title={m.cta} description={m.ctaHelp}>
              {input("ctaText", m.ctaText, 300, m.ctaTextHelp)}
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor="work-service">{m.servicePage}</Label>
                <Select
                  id="work-service"
                  value={values.servicePageId ?? ""}
                  onChange={(event) => patch({ servicePageId: event.target.value || null })}
                  {...errorProps(errors, "servicePageId", "work-service-help")}
                >
                  <option value="">{m.noServicePage}</option>
                  {pages.map((page) => (
                    <option key={page.id} value={page.id}>
                      {page.published ? page.title : m.unpublishedPage(page.title)}
                    </option>
                  ))}
                </Select>
                <p id="work-service-help" className="text-label text-ink-secondary">
                  {m.servicePageHelp}
                </p>
                <FieldError errors={errors} path="servicePageId" />
              </div>
            </Section>

            <Section collapsible id="work-seo" title={m.seo} description={m.seoHelp}>
              {input("slug", m.slug, 80, m.slugHelp)}
              {input("seoTitle", m.seoTitle, 200)}
              <div className="flex flex-col gap-1">
                <Label htmlFor="work-seoDescription">{m.seoDescription}</Label>
                <Textarea
                  id="work-seoDescription"
                  rows={3}
                  maxLength={500}
                  value={values.seoDescription}
                  onChange={(event) => patch({ seoDescription: event.target.value })}
                  {...errorProps(errors, "seoDescription")}
                />
                <FieldError errors={errors} path="seoDescription" />
              </div>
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
    </div>
  );
}
