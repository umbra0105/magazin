"use client";

import { ExternalLink } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { LEGAL_NOTE_MAX, LEGAL_SUMMARY_MAX, LEGAL_TITLE_MAX } from "@ecom/shared/legal";
import { Button, Input, Label, Section, buttonVariants } from "@ecom/ui";
import {
  createLegalDraft,
  generateLegalDraft,
  markLegalReviewed,
  publishLegalVersion,
  saveLegalDraft,
} from "@/app/(admin)/admin/continut/pagini-legale/actions";
import { FieldError, errorProps, focusFirstError } from "@/components/admin/content/field-error";
import { TextBlockEditor } from "@/components/admin/content/text-block-editor";
import { UnsavedChangesProvider, useDirtyFlag } from "@/components/admin/products/unsaved-changes";
import { UntilActive } from "@/components/until-active";
import type { ProductActionFailure } from "@/lib/product-action-support";
import { getMessages } from "@/messages";
import { ReplaceDraftDialog, RequiredTextDialog } from "./legal-dialogs";

const m = getMessages().admin.legal;
const e = m.editor;

export interface WorkspaceDraft {
  id: string;
  versionNumber: number;
  revision: number;
  title: string;
  /** Textul salvat, deja curățat pe server. */
  content: string;
  /** `null` cât ciorna nu e marcată «revizuit juridic». */
  review: { note: string; when: string } | null;
  notes: readonly string[];
}

export interface LegalWorkspaceProps {
  kind: string;
  pageName: string;
  publishedVersion: number | null;
  publicPath: string | null;
  draft: WorkspaceDraft | null;
  /** Numele datelor schimbate de la ultima generare. */
  changed: readonly string[];
  canWrite: boolean;
  canPublish: boolean;
}

/**
 * Partea de lucru a paginii unui tip (docs/17 §4, 8b–8c). Serverul hotărăște tot (drepturi, curățare, reguli de
 * publicare); aici doar ce se vede și ce se trimite, cu revizia pe care o are omul în față.
 */
export function LegalWorkspace(props: LegalWorkspaceProps) {
  return (
    <UnsavedChangesProvider message={e.leaveWarning}>
      <Workspace {...props} />
    </UnsavedChangesProvider>
  );
}

function Workspace(props: LegalWorkspaceProps) {
  const { kind, draft, canWrite, publicPath } = props;
  const router = useRouter();
  const [announcement, setAnnouncement] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const start = (action: typeof createLegalDraft | typeof generateLegalDraft, done: string) => {
    setProblem(null);
    setAnnouncement("");
    startTransition(async () => {
      try {
        const result = await action({ kind });
        if (!result.ok) return setProblem(result.message ?? e.errors.generic);
        setAnnouncement(done);
        router.refresh();
      } catch {
        setProblem(e.errors.generic);
      }
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        {canWrite && !draft ? (
          <>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => start(generateLegalDraft, m.generated)}
            >
              {m.generate}
            </Button>
            <Button
              variant="outline"
              disabled={pending}
              onClick={() => start(createLegalDraft, m.created)}
            >
              {m.newDraft}
            </Button>
          </>
        ) : null}
        {publicPath ? (
          <a
            href={publicPath}
            target="_blank"
            rel="noopener"
            className={buttonVariants({ variant: "ghost" })}
          >
            {m.viewPublic}
            <ExternalLink aria-hidden="true" className="size-4" />
          </a>
        ) : null}
      </div>
      <p
        role="status"
        aria-live="polite"
        data-legal-announcement
        className="text-body empty:hidden"
      >
        {announcement}
      </p>
      {problem ? (
        <p
          role="alert"
          data-problem
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {problem}
        </p>
      ) : null}
      {draft ? (
        <DraftEditor key={draft.id} {...props} draft={draft} announce={setAnnouncement} />
      ) : props.changed.length > 0 ? (
        <ChangedData labels={props.changed} />
      ) : null}
    </div>
  );
}

function ChangedData({ labels }: { labels: readonly string[] }) {
  return (
    <p
      data-legal-changed
      className="rounded-lg bg-tone-warning-bg p-3 text-body text-tone-warning-fg"
    >
      {m.changedData(labels.join(", "))}
    </p>
  );
}

type Dialogs = "review" | "publish" | "replace" | null;

function DraftEditor({
  kind,
  pageName,
  publishedVersion,
  draft,
  changed,
  canWrite,
  canPublish,
  announce,
}: LegalWorkspaceProps & { draft: WorkspaceDraft; announce: (text: string) => void }) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [saved, setSaved] = useState({ title: draft.title, content: draft.content });
  const [title, setTitle] = useState(draft.title);
  const [content, setContent] = useState(draft.content);
  const [revision, setRevision] = useState(draft.revision);
  // editorul își ia textul doar la montare: o cheie nouă îl reîncarcă cu ce a salvat serverul
  const [editor, setEditor] = useState({ key: 0, html: draft.content });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [dialog, setDialog] = useState<Dialogs>(null);
  const [pending, startTransition] = useTransition();
  const dirty = title !== saved.title || content !== saved.content;
  useDirtyFlag("legal", dirty);
  const reviewed = draft.review !== null && !dirty;

  const fail = (result: ProductActionFailure) => {
    const fields = result.fields ? { ...result.fields } : {};
    setErrors(fields);
    setProblem(
      Object.keys(fields).length > 0 ? e.errors.fix : (result.message ?? e.errors.generic),
    );
    focusFirstError(formRef.current);
  };

  const run = (task: () => Promise<void>) => {
    setProblem(null);
    setStatus("");
    announce("");
    startTransition(async () => {
      try {
        await task();
      } catch {
        setProblem(e.errors.generic);
      }
    });
  };

  /** Ce a rămas pe server, pus pe ecran: revizuirea se face pe exact acest text. */
  const adopt = (next: { title: string; content: string }, sentContent: string) => {
    setSaved(next);
    setTitle(next.title);
    setContent(next.content);
    if (next.content !== sentContent) {
      setEditor((current) => ({ key: current.key + 1, html: next.content }));
    }
  };

  const save = (event: FormEvent) => {
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    if (!canWrite) return;
    const sent = { title, content };
    run(async () => {
      const result = await saveLegalDraft({ id: draft.id, ...sent, expectedRevision: revision });
      if (!result.ok) return fail(result);
      setErrors({});
      setRevision(result.revision);
      adopt({ title: result.title, content: result.content }, sent.content);
      setStatus(result.changed ? e.saved : e.unchanged);
      router.refresh();
    });
  };

  const replace = () => {
    setDialog(null);
    run(async () => {
      const result = await generateLegalDraft({ kind, replaceRevision: revision });
      if (!result.ok) return fail(result);
      setErrors({});
      setRevision(result.revision);
      adopt({ title: result.title, content: result.content }, content);
      setStatus(m.generated);
      router.refresh();
    });
  };

  const markReviewed = (note: string) => {
    run(async () => {
      const result = await markLegalReviewed({ id: draft.id, note, expectedRevision: revision });
      if (!result.ok) return setProblem(result.message ?? e.errors.generic);
      setDialog(null);
      setStatus(m.review.marked);
      router.refresh();
    });
  };

  const publish = (changeSummary: string) => {
    run(async () => {
      const result = await publishLegalVersion({
        id: draft.id,
        changeSummary,
        expectedRevision: revision,
      });
      if (!result.ok) return setProblem(result.message ?? e.errors.generic);
      setDialog(null);
      announce(m.publish.done(draft.versionNumber));
      router.refresh();
    });
  };

  const open = (next: Dialogs) => {
    setProblem(null);
    setDialog(next);
  };

  return (
    <div className="flex flex-col gap-6">
      {draft.review === null ? (
        <p
          data-legal-template-warning
          className="rounded-lg bg-tone-warning-bg p-3 text-body font-semibold text-tone-warning-fg"
        >
          {m.templateWarning}
        </p>
      ) : null}
      {changed.length > 0 ? <ChangedData labels={changed} /> : null}
      {draft.notes.length > 0 ? (
        <div data-legal-notes className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-4">
          <h2 className="text-section">{m.notes}</h2>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-body text-ink-secondary">
            {draft.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <form ref={formRef} onSubmit={save} noValidate className="flex flex-col gap-6">
        <UntilActive>
          <Section
            id="legal-draft"
            title={e.heading(draft.versionNumber)}
            action={
              canWrite ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() => open("replace")}
                >
                  {m.generate}
                </Button>
              ) : null
            }
          >
            <div className="flex flex-col gap-1">
              <Label htmlFor="legal-title">{e.title}</Label>
              <Input
                id="legal-title"
                value={title}
                maxLength={LEGAL_TITLE_MAX}
                disabled={!canWrite}
                onChange={(event) => {
                  setStatus("");
                  setTitle(event.target.value);
                }}
                {...errorProps(errors, "title")}
              />
              <FieldError errors={errors} path="title" />
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-label text-ink-secondary">{e.content}</span>
              <TextBlockEditor
                key={editor.key}
                id="legal-content"
                initialHtml={editor.html}
                label={e.content}
                editable={canWrite}
                invalid={errors["content"] !== undefined}
                describedBy="legal-content-help"
                onChange={(html) => {
                  setStatus("");
                  setContent(html);
                }}
              />
              <p id="legal-content-help" className="text-label text-ink-secondary">
                {e.placeholdersHelp}
              </p>
              <FieldError errors={errors} path="content" />
            </div>
          </Section>

          <Section id="legal-review" title={m.review.heading}>
            <p data-legal-review className="text-body">
              {draft.review ? m.review.done(draft.review.note, draft.review.when) : m.review.none}
            </p>
            {canPublish ? (
              <div className="flex flex-col items-start gap-1">
                <Button
                  type="button"
                  variant="outline"
                  disabled={dirty || pending}
                  aria-describedby={dirty ? "legal-save-first" : undefined}
                  onClick={() => open("review")}
                >
                  {m.review.open}
                </Button>
                {dirty ? (
                  <p id="legal-save-first" className="text-label text-ink-secondary">
                    {e.saveFirst}
                  </p>
                ) : null}
              </div>
            ) : (
              <p className="text-body text-ink-secondary">{m.review.ownerOnly}</p>
            )}
          </Section>

          <div
            data-save-bar
            className="sticky bottom-0 z-10 -mx-1 flex flex-col gap-2 border-t border-line-control bg-surface-page px-1 py-3"
          >
            {problem && dialog === null ? (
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
                <Button type="submit" variant="outline" disabled={pending}>
                  {e.save}
                </Button>
              ) : null}
              {canPublish ? (
                <Button
                  type="button"
                  disabled={!reviewed || pending}
                  aria-describedby={!reviewed ? "legal-needs-review" : undefined}
                  onClick={() => open("publish")}
                >
                  {m.publish.open}
                </Button>
              ) : null}
              {dirty || pending ? (
                <Button type="button" variant="ghost" disabled>
                  {e.preview}
                  <ExternalLink aria-hidden="true" className="size-4" />
                </Button>
              ) : (
                <a
                  href={`/admin/previzualizare/pagini-legale/${draft.id}`}
                  target="_blank"
                  rel="noopener"
                  className={buttonVariants({ variant: "ghost" })}
                >
                  {e.preview}
                  <ExternalLink aria-hidden="true" className="size-4" />
                </a>
              )}
              {canPublish && !reviewed ? (
                <span id="legal-needs-review" className="text-body text-ink-secondary">
                  {m.review.needsReview}
                </span>
              ) : null}
              {dirty && !pending ? (
                <span data-unsaved-mark className="text-body text-ink-secondary">
                  {e.unsaved}
                </span>
              ) : null}
              <p
                role="status"
                aria-live="polite"
                data-legal-status
                className="text-body text-ink-secondary"
              >
                {pending ? e.saving : status}
              </p>
            </div>
          </div>
        </UntilActive>
      </form>

      {dialog === "replace" ? (
        <ReplaceDraftDialog onConfirm={replace} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === "review" ? (
        <RequiredTextDialog
          title={m.review.title}
          text={[m.review.text]}
          label={m.review.note}
          help={m.review.noteHelp}
          confirmLabel={m.review.confirm}
          maxLength={LEGAL_NOTE_MAX}
          error={problem}
          pending={pending}
          onConfirm={markReviewed}
          onClose={() => setDialog(null)}
        />
      ) : null}
      {dialog === "publish" ? (
        <RequiredTextDialog
          title={m.publish.title(draft.versionNumber)}
          text={[
            m.publish.text(draft.versionNumber, pageName),
            publishedVersion === null ? m.publish.first : m.publish.replaces(publishedVersion),
          ]}
          warning={m.publish.warning}
          label={m.publish.summary}
          confirmLabel={m.publish.confirm(draft.versionNumber)}
          maxLength={LEGAL_SUMMARY_MAX}
          error={problem}
          pending={pending}
          onConfirm={publish}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}
