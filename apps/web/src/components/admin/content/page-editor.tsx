"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import type { Block, BlockType, FieldSpec, PageEditorOptions, PagePlacement } from "@ecom/core";
import { Button, Input, Label, Section, Select, Textarea, buttonVariants } from "@ecom/ui";
import {
  applyContentTemplate,
  deleteContentPage,
  publishContentPage,
  saveContentDraft,
  unpublishContentPage,
} from "@/app/(admin)/admin/continut/pagini/actions";
import { saveBlockPreset } from "@/app/(admin)/admin/continut/blocuri/actions";
import { UnsavedChangesProvider, useDirtyFlag } from "@/components/admin/products/unsaved-changes";
import { UntilActive } from "@/components/until-active";
import type { ProductActionFailure } from "@/lib/product-action-support";
import type { TemplateView } from "@/lib/cms-templates";
import { getMessages } from "@/messages";
import { ApplyTemplateDialog } from "./apply-template-dialog";
import { BlockCard } from "./block-card";
import { BlockFields } from "./block-fields";
import { ConfirmDialog } from "./confirm-dialog";
import { FieldError, errorProps, focusFirstError, type FieldErrors } from "./field-error";
import type { FieldEnvironment } from "./field-types";
import { InsertPresetDialog } from "./insert-preset-dialog";
import { PageStatus } from "./page-status";
import { PresetNameDialog } from "./preset-name-dialog";

const m = getMessages().admin.content;
const e = m.editor;

export interface EditorBlock {
  id: string;
  type: BlockType;
  data: Record<string, unknown>;
  /** Rămâne în ciornă, dar nu se arată. */
  hidden?: true;
}

export interface BlockDefinitionView {
  type: BlockType;
  fields: readonly FieldSpec[];
  defaults: Record<string, unknown>;
}

export interface EditorPage {
  id: string;
  isHome: boolean;
  title: string;
  slug: string;
  seoTitle: string;
  seoDescription: string;
  noindex: boolean;
  /** Locul din magazin al paginii; `null` = la adresa ei. */
  placement: PagePlacement | null;
  status: "draft" | "published";
  hasUnpublishedChanges: boolean;
  /** Adresa publică a variantei publicate; `null` cât pagina nu e publicată. */
  publishedPath: string | null;
  blocks: EditorBlock[];
  skippedCount: number;
  /** Amprenta ciornei deschise, dată înapoi la fiecare scriere. */
  stamp: string;
}

export interface PageEditorProps {
  page: EditorPage;
  definitions: readonly BlockDefinitionView[];
  /** Tipurile care nu se oferă la «Adaugă bloc» (de exemplu «Din blog» cu blogul oprit). */
  hiddenTypes?: readonly BlockType[];
  options: PageEditorOptions;
  thumbs: Readonly<Record<string, string>>;
  templates: readonly TemplateView[];
  canWrite: boolean;
  canPickMedia: boolean;
}

type Draft = Pick<
  EditorPage,
  "title" | "slug" | "seoTitle" | "seoDescription" | "noindex" | "placement" | "blocks"
>;

const newBlockId = (): string =>
  `b${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;

export function PageEditor(props: PageEditorProps) {
  return (
    <UnsavedChangesProvider message={e.leaveWarning}>
      <Editor {...props} />
    </UnsavedChangesProvider>
  );
}

function Editor(props: PageEditorProps) {
  const { page, definitions, options, thumbs, templates, canWrite, canPickMedia } = props;
  const hiddenTypes: readonly BlockType[] = props.hiddenTypes ?? [];
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const initial: Draft = {
    title: page.title,
    slug: page.slug,
    seoTitle: page.seoTitle,
    seoDescription: page.seoDescription,
    noindex: page.noindex,
    placement: page.placement,
    blocks: page.blocks,
  };
  const [draft, setDraft] = useState<Draft>(initial);
  // nu se ia din props la reîmprospătare: ar trece peste o schimbare făcută în alt loc, fără să o fi văzut
  const stamp = useRef(page.stamp);
  const [saved, setSaved] = useState(() => JSON.stringify(initial));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [addType, setAddType] = useState<BlockType>(definitions[0]?.type ?? "richText");
  const [removing, setRemoving] = useState<number | null>(null);
  const [confirm, setConfirm] = useState<"unpublish" | "delete" | null>(null);
  const [choosingTemplate, setChoosingTemplate] = useState(false);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const [savingBlock, setSavingBlock] = useState<EditorBlock | null>(null);
  const [inserting, setInserting] = useState(false);
  const [newThumbs, setNewThumbs] = useState<Record<string, string>>({});
  const [pending, startTransition] = useTransition();
  const dirty = useMemo(() => JSON.stringify(draft) !== saved, [draft, saved]);
  useDirtyFlag("page", dirty);

  const byType = new Map(definitions.map((definition) => [definition.type, definition]));
  const nameOf = (type: BlockType) => m.blocks[type].name;
  const env: FieldEnvironment = {
    options,
    thumbs: { ...thumbs, ...newThumbs },
    setThumb: (mediaId, url) => setNewThumbs((current) => ({ ...current, [mediaId]: url })),
    canPickMedia,
    canWrite,
  };

  const patch = (change: Partial<Draft>) => {
    setStatus("");
    setDraft((current) => ({ ...current, ...change }));
  };
  const setBlock = (index: number, data: Record<string, unknown>) => {
    setStatus("");
    setDraft((current) => ({
      ...current,
      blocks: current.blocks.map((block, i) => (i === index ? { ...block, data } : block)),
    }));
  };

  const move = (index: number, delta: number) => {
    const blocks = [...draft.blocks];
    const [block] = blocks.splice(index, 1);
    if (!block) return;
    blocks.splice(index + delta, 0, block);
    setErrors({});
    patch({ blocks });
    setStatus(e.live.moved(nameOf(block.type), index + delta + 1));
  };

  const add = () => {
    const definition = byType.get(addType);
    if (!definition) return;
    patch({
      blocks: [
        ...draft.blocks,
        { id: newBlockId(), type: addType, data: structuredClone(definition.defaults) },
      ],
    });
    setStatus(e.live.added(nameOf(addType)));
  };

  /** Ascunde sau arată un bloc: rămâne în pagină, cu tot ce are scris. */
  const toggleHidden = (index: number) => {
    const block = draft.blocks[index];
    if (!block) return;
    const { hidden, ...rest } = block;
    patch({
      blocks: draft.blocks.map((one, i) =>
        i === index ? (hidden ? rest : { ...rest, hidden: true }) : one,
      ),
    });
    setStatus(hidden ? e.live.shown(nameOf(block.type)) : e.live.hidden(nameOf(block.type)));
  };

  const toggle = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /** O copie în aceeași pagină, cu identificator nou, imediat după original. */
  const duplicate = (index: number) => {
    const block = draft.blocks[index];
    if (!block) return;
    const blocks = [...draft.blocks];
    blocks.splice(index + 1, 0, { ...structuredClone(block), id: newBlockId() });
    setErrors({});
    patch({ blocks });
    setStatus(e.live.duplicated(nameOf(block.type), index + 2));
  };

  /** Copia unui bloc salvat, primită de la server, la sfârșitul paginii. */
  const insert = (name: string, block: Block, blockThumbs: Record<string, string>) => {
    setInserting(false);
    setNewThumbs((current) => ({ ...current, ...blockThumbs }));
    patch({ blocks: [...draft.blocks, block as unknown as EditorBlock] });
    setStatus(m.presets.live.inserted(name));
  };

  const remove = (index: number) => {
    const block = draft.blocks[index];
    setRemoving(null);
    if (!block) return;
    setErrors({});
    patch({ blocks: draft.blocks.filter((_, i) => i !== index) });
    setStatus(e.live.removed(nameOf(block.type)));
  };

  const fail = (result: ProductActionFailure) => {
    const fields: Record<string, string> = result.fields
      ? { ...result.fields }
      : result.code.startsWith("CMS_SLUG")
        ? { slug: result.message ?? "" }
        : {};
    setErrors(fields);
    // un card restrâns cu o eroare se extinde singur, ca focusul să ajungă la câmp
    const broken = new Set(
      Object.keys(fields).map(
        (path) => draft.blocks[Number(/^blocks\.(\d+)\./.exec(path)?.[1])]?.id,
      ),
    );
    setCollapsed((current) => new Set([...current].filter((id) => !broken.has(id))));
    setProblem(
      Object.keys(fields).length > 0 ? e.errors.fix : (result.message ?? e.errors.generic),
    );
    focusFirstError(formRef.current);
  };

  /** Salvează sau publică ce e pe ecran; la reușită, starea de pe server se reîncarcă. */
  const submit = (action: typeof saveContentDraft, done: string) => {
    const sent = draft;
    setProblem(null);
    setStatus("");
    startTransition(async () => {
      try {
        const result = await action({ id: page.id, ...sent, baseStamp: stamp.current });
        if (!result.ok) return fail(result);
        stamp.current = result.stamp;
        setErrors({});
        setSaved(JSON.stringify(sent));
        setStatus(done);
        router.refresh();
      } catch {
        setProblem(e.errors.generic);
      }
    });
  };

  /** Șablonul se aplică pe server peste ciorna salvată; pe ecran se schimbă doar blocurile. */
  const applyTemplate = (template: TemplateView) => {
    setChoosingTemplate(false);
    setProblem(null);
    setStatus("");
    startTransition(async () => {
      try {
        const result = await applyContentTemplate({
          id: page.id,
          templateId: template.id,
          baseStamp: stamp.current,
        });
        if (!result.ok) return fail(result);
        stamp.current = result.stamp;
        const blocks = result.blocks as unknown as EditorBlock[];
        setErrors({});
        setDraft((current) => ({ ...current, blocks }));
        setSaved((current) => JSON.stringify({ ...(JSON.parse(current) as Draft), blocks }));
        setStatus(e.live.templateApplied(template.name));
        router.refresh();
      } catch {
        setProblem(e.errors.generic);
      }
    });
  };

  const onSave = (event: FormEvent) => {
    // formularele din dialogurile portate (selectorul de media) urcă aici prin React: nu sunt salvarea paginii
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    if (canWrite) submit(saveContentDraft, e.live.saved);
  };

  const runConfirmed = () => {
    const kind = confirm;
    setConfirm(null);
    startTransition(async () => {
      try {
        if (kind === "delete") {
          const result = await deleteContentPage({ id: page.id });
          if (!result.ok) return fail(result);
          setSaved(JSON.stringify(draft));
          router.push("/admin/continut/pagini");
          return;
        }
        const result = await unpublishContentPage({ id: page.id });
        if (!result.ok) return fail(result);
        setStatus(e.live.unpublished);
        router.refresh();
      } catch {
        setProblem(e.errors.generic);
      }
    });
  };

  const heading = page.isHome ? e.homeTitle : page.title;
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link
          href="/admin/continut/pagini"
          className="w-fit rounded-sm text-body text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {e.back}
        </Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-title">{heading}</h1>
            <PageStatus status={page.status} unpublished={false} />
          </div>
          <div className="flex flex-wrap gap-2">
            {page.publishedPath ? (
              <a
                href={page.publishedPath}
                target="_blank"
                rel="noopener"
                className={buttonVariants({ variant: "outline" })}
              >
                {e.viewPublished}
                <ExternalLink aria-hidden="true" className="size-4" />
              </a>
            ) : null}
            {canWrite && !page.isHome && page.status === "published" ? (
              <Button variant="outline" disabled={pending} onClick={() => setConfirm("unpublish")}>
                {e.unpublish}
              </Button>
            ) : null}
            {canWrite && !page.isHome ? (
              <Button variant="destructive" disabled={pending} onClick={() => setConfirm("delete")}>
                {e.delete}
              </Button>
            ) : null}
          </div>
        </div>
        {page.hasUnpublishedChanges ? (
          <p
            data-unpublished-changes
            className="rounded-lg bg-tone-warning-bg p-3 text-body text-tone-warning-fg"
          >
            {e.unpublishedChanges}
          </p>
        ) : null}
        {!canWrite ? (
          <p role="note" className="rounded-lg bg-surface-subtle p-3 text-body">
            {m.pages.readOnly}
          </p>
        ) : null}
        {page.skippedCount > 0 ? (
          <p
            role="alert"
            className="rounded-lg bg-tone-warning-bg p-3 text-body text-tone-warning-fg"
          >
            {e.skipped(page.skippedCount)}
          </p>
        ) : null}
      </header>

      <form ref={formRef} onSubmit={onSave} noValidate className="flex flex-col gap-6">
        <UntilActive>
          <fieldset disabled={!canWrite} className="flex min-w-0 flex-col gap-6">
            <Section collapsible id="page-settings" title={e.settings}>
              <div className="flex flex-col gap-1">
                <Label htmlFor="page-title">{e.name}</Label>
                <Input
                  id="page-title"
                  value={draft.title}
                  maxLength={200}
                  onChange={(event) => patch({ title: event.target.value })}
                  {...errorProps(errors, "title")}
                />
                <FieldError errors={errors} path="title" />
              </div>
              {page.isHome ? null : (
                <div className="flex flex-col gap-1">
                  <Label htmlFor="page-placement">{e.placement}</Label>
                  <Select
                    id="page-placement"
                    value={draft.placement ?? ""}
                    onChange={(event) =>
                      patch({ placement: (event.target.value || null) as PagePlacement | null })
                    }
                    {...errorProps(errors, "placement", "page-placement-help")}
                  >
                    <option value="">{e.placements.own}</option>
                    <option value="works">{e.placements.works}</option>
                    <option value="contact">{e.placements.contact}</option>
                  </Select>
                  <p id="page-placement-help" className="text-label text-ink-secondary">
                    {e.placementHelp}
                  </p>
                  <FieldError errors={errors} path="placement" />
                </div>
              )}
              {page.isHome ? (
                <p className="text-body text-ink-secondary">{e.homeAddress}</p>
              ) : (
                <div className="flex flex-col gap-1">
                  <Label htmlFor="page-slug">{e.slug}</Label>
                  <Input
                    id="page-slug"
                    value={draft.slug}
                    maxLength={80}
                    onChange={(event) => patch({ slug: event.target.value })}
                    {...errorProps(errors, "slug", "page-slug-help")}
                  />
                  <p id="page-slug-help" className="text-label text-ink-secondary">
                    {e.slugHelp}
                  </p>
                  <FieldError errors={errors} path="slug" />
                </div>
              )}
              <div className="flex flex-col gap-1">
                <Label htmlFor="page-seo-title">{e.seoTitle}</Label>
                <Input
                  id="page-seo-title"
                  value={draft.seoTitle}
                  maxLength={200}
                  onChange={(event) => patch({ seoTitle: event.target.value })}
                  {...errorProps(errors, "seoTitle", "page-seo-title-help")}
                />
                <p id="page-seo-title-help" className="text-label text-ink-secondary">
                  {e.seoTitleHelp}
                </p>
                <FieldError errors={errors} path="seoTitle" />
              </div>
              <div className="flex flex-col gap-1">
                <Label htmlFor="page-seo-description">{e.seoDescription}</Label>
                <Textarea
                  id="page-seo-description"
                  rows={2}
                  value={draft.seoDescription}
                  maxLength={500}
                  onChange={(event) => patch({ seoDescription: event.target.value })}
                  {...errorProps(errors, "seoDescription")}
                />
                <FieldError errors={errors} path="seoDescription" />
              </div>
              <label className="flex min-h-(--control-h) items-center gap-2 text-body">
                <input
                  type="checkbox"
                  className="size-4 accent-brand"
                  checked={draft.noindex}
                  onChange={(event) => patch({ noindex: event.target.checked })}
                />
                {e.noindex}
              </label>
            </Section>

            <Section
              collapsible
              id="page-blocks"
              title={e.blocks}
              action={
                canWrite ? (
                  <div className="flex flex-col items-start gap-1 sm:items-end">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={dirty || pending}
                      aria-describedby={dirty ? "apply-template-hint" : undefined}
                      onClick={() => setChoosingTemplate(true)}
                    >
                      {m.templates.apply}
                    </Button>
                    {dirty ? (
                      <p id="apply-template-hint" className="text-label text-ink-secondary">
                        {m.templates.saveFirst}
                      </p>
                    ) : null}
                  </div>
                ) : null
              }
            >
              <FieldError errors={errors} path="blocks" />
              {draft.blocks.length === 0 ? (
                <p className="text-body text-ink-secondary">{e.noBlocks}</p>
              ) : null}
              <ol className="flex flex-col gap-4">
                {draft.blocks.map((block, index) => {
                  const definition = byType.get(block.type);
                  if (!definition) return null;
                  return (
                    <BlockCard
                      key={block.id}
                      id={block.id}
                      type={block.type}
                      data={block.data}
                      index={index}
                      total={draft.blocks.length}
                      expanded={!collapsed.has(block.id)}
                      canWrite={canWrite}
                      hidden={block.hidden === true}
                      onToggleHidden={() => toggleHidden(index)}
                      onToggle={() => toggle(block.id)}
                      onMove={(delta) => move(index, delta)}
                      onDuplicate={() => duplicate(index)}
                      onSavePreset={() => setSavingBlock(block)}
                      onRemove={() => setRemoving(index)}
                    >
                      <FieldError errors={errors} path={`blocks.${index}.id`} />
                      <BlockFields
                        fields={definition.fields}
                        data={block.data}
                        onChange={(data) => setBlock(index, data)}
                        texts={m.blocks[block.type]}
                        path={`blocks.${index}.data`}
                        idBase={`block-${block.id}`}
                        errors={errors}
                        env={env}
                      />
                    </BlockCard>
                  );
                })}
              </ol>
              {canWrite ? (
                <div className="flex flex-wrap items-end gap-2">
                  <div className="flex min-w-56 flex-col gap-1">
                    <Label htmlFor="add-block-type">{e.addType}</Label>
                    <Select
                      id="add-block-type"
                      value={addType}
                      onChange={(event) => setAddType(event.target.value as BlockType)}
                    >
                      {definitions
                        .filter((one) => !hiddenTypes.includes(one.type))
                        .map((definition) => (
                          <option key={definition.type} value={definition.type}>
                            {nameOf(definition.type)}
                          </option>
                        ))}
                    </Select>
                  </div>
                  <Button type="button" variant="outline" onClick={add}>
                    {e.add}
                  </Button>
                  <Button type="button" variant="ghost" onClick={() => setInserting(true)}>
                    {m.presets.insert.title}
                  </Button>
                </div>
              ) : null}
            </Section>
          </fieldset>

          <div
            data-save-bar
            className="sticky bottom-0 z-10 -mx-1 flex flex-col gap-2 border-t border-line-control bg-surface-page px-1 py-3"
          >
            {problem ? (
              <p
                role="alert"
                data-problem
                className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
              >
                {problem}
              </p>
            ) : null}
            <div className="flex flex-wrap items-center gap-3">
              {canWrite ? (
                <>
                  {/* primul buton de trimitere al formularului: un Enter într-un câmp salvează ciorna, nu publică */}
                  <Button type="submit" variant="outline" disabled={pending}>
                    {e.saveDraft}
                  </Button>
                  <Button
                    type="button"
                    disabled={pending}
                    onClick={() => submit(publishContentPage, e.live.published)}
                  >
                    {e.publish}
                  </Button>
                </>
              ) : null}
              {dirty || pending ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled
                  aria-describedby={dirty && !pending ? "preview-hint" : undefined}
                >
                  {m.preview.open}
                  <ExternalLink aria-hidden="true" className="size-4" />
                </Button>
              ) : (
                <a
                  href={`/admin/previzualizare/pagini/${page.id}`}
                  target="_blank"
                  rel="noopener"
                  className={buttonVariants({ variant: "ghost" })}
                >
                  {m.preview.open}
                  <ExternalLink aria-hidden="true" className="size-4" />
                </a>
              )}
              {dirty && !pending ? (
                <span id="preview-hint" data-preview-hint className="text-body text-ink-secondary">
                  {m.preview.saveFirst}
                </span>
              ) : null}
              {dirty && !pending ? (
                <span data-unsaved-mark className="text-body text-ink-secondary">
                  {e.unsaved}
                </span>
              ) : null}
              <p role="status" aria-live="polite" className="text-body text-ink-secondary">
                {pending ? e.saving : status}
              </p>
            </div>
          </div>
        </UntilActive>
      </form>

      {savingBlock ? (
        <PresetNameDialog
          title={m.presets.save.title}
          note={m.presets.save.note}
          confirmLabel={m.presets.save.confirm}
          onSubmit={(name) =>
            saveBlockPreset({ name, block: { type: savingBlock.type, data: savingBlock.data } })
          }
          onDone={(name) => {
            setSavingBlock(null);
            setStatus(m.presets.live.saved(name));
          }}
          onClose={() => setSavingBlock(null)}
        />
      ) : null}
      {inserting ? (
        <InsertPresetDialog onInsert={insert} onClose={() => setInserting(false)} />
      ) : null}
      {choosingTemplate ? (
        <ApplyTemplateDialog
          templates={templates}
          blockCount={draft.blocks.length + page.skippedCount}
          onClose={() => setChoosingTemplate(false)}
          onConfirm={applyTemplate}
        />
      ) : null}
      <ConfirmDialog
        open={removing !== null}
        title={e.removeTitle}
        text={e.removeText}
        confirmLabel={e.removeConfirm}
        cancelLabel={e.cancel}
        closeLabel={e.close}
        onClose={() => setRemoving(null)}
        onConfirm={() => remove(removing ?? -1)}
      />
      <ConfirmDialog
        open={confirm !== null}
        title={confirm === "delete" ? e.deleteTitle : e.unpublishTitle}
        text={confirm === "delete" ? e.deleteText : e.unpublishText}
        confirmLabel={confirm === "delete" ? e.delete : e.unpublish}
        cancelLabel={e.cancel}
        closeLabel={e.close}
        onClose={() => setConfirm(null)}
        onConfirm={runConfirmed}
      />
    </div>
  );
}
