"use client";

import {
  ArrowLeft,
  ExternalLink,
  History,
  LayoutList,
  Monitor,
  Smartphone,
  Undo2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import type { BlockType, PageEditorOptions, PagePlacement } from "@ecom/core";
import { Badge, BottomSheet, Button, buttonVariants, useIsPhone } from "@ecom/ui";
import {
  discardEditedDraft,
  publishEditedPage,
  restoreEditedRevision,
  saveEditedBlocks,
} from "@/app/(preview)/admin/editor-actions";
import { ConfirmDialog } from "@/components/admin/content/confirm-dialog";
import { adminPortal } from "@/components/admin/content/admin-portal";
import { focusFirstError, type FieldErrors } from "@/components/admin/content/field-error";
import type { FieldEnvironment } from "@/components/admin/content/field-types";
import { getMessages } from "@/messages";
import { ElsewherePanel } from "./elsewhere-panel";
import type { SummaryValues } from "@/lib/block-summary";
import { HistoryDialog } from "./history-dialog";
import {
  clickedView,
  copyBlock,
  insertAfter,
  isDirty,
  moveAt,
  newBlockId,
  withHidden,
  type BlockForm,
  type ClickedView,
} from "./model";
import {
  EDITOR_SOURCE,
  FRAME_SOURCE,
  type EditorMessage,
  type Elsewhere,
  type FrameMessage,
  type FrameSelection,
} from "./protocol";
import { SectionList } from "./section-list";
import { SectionPanel, type EditorDefinition, type PanelTab } from "./section-panel";
import type { EditorBlock, EditorState } from "./types";

const m = getMessages().admin.siteEditor;
const content = getMessages().admin.content;

/** Lățimea la care se desenează pagina «pe calculator»; într-o zonă mai îngustă se micșorează, nu trece pe aspect de tabletă. */
const DESKTOP_WIDTH = 1280;
const PHONE_WIDTH = 390;

export interface SiteEditorProps {
  pageId: string;
  name: string;
  isHome: boolean;
  placement: PagePlacement | null;
  /** Adresa din magazin a variantei publicate. */
  publicPath: string | null;
  initial: EditorState;
  definitions: readonly EditorDefinition[];
  hiddenTypes: readonly BlockType[];
  options: PageEditorOptions;
  /** Numele magazinului și sloganul, pentru rezumatele secțiunilor. */
  textValues: SummaryValues;
  canWrite: boolean;
  canPickMedia: boolean;
  locale: string;
  timeZone: string;
}

type Selection =
  | {
      kind: "block";
      id: string;
      view: ClickedView | null;
      elsewhere: Elsewhere | undefined;
      /** Căile de încadrat în pagină. */
      highlight: string[];
      /** Aleasă din listă: pagina derulează până la ea. */
      scroll: boolean;
    }
  | { kind: "elsewhere"; elsewhere: Elsewhere }
  | null;

type Confirm = { kind: "discard" } | { kind: "leave" } | { kind: "remove"; id: string } | null;

const formOf = (block: EditorBlock): BlockForm => ({ data: block.data, style: block.style });

const applyForm = (block: EditorBlock, form: BlockForm): EditorBlock => {
  const rest: EditorBlock = { ...block, data: form.data };
  delete rest.style;
  return form.style && Object.keys(form.style).length > 0 ? { ...rest, style: form.style } : rest;
};

const selectBlock = (
  id: string,
  extra: Partial<Extract<Selection, { kind: "block" }>> = {},
): Selection => ({
  kind: "block",
  id,
  view: null,
  elsewhere: undefined,
  highlight: [],
  scroll: true,
  ...extra,
});

export function SiteEditor(props: SiteEditorProps) {
  const { pageId, isHome, definitions, canWrite } = props;
  const router = useRouter();
  const phone = useIsPhone();
  const [doc, setDoc] = useState(props.initial);
  const [selection, setSelection] = useState<Selection>(null);
  const [form, setForm] = useState<BlockForm | null>(null);
  const [title, setTitle] = useState(props.initial.title);
  const [tab, setTab] = useState<PanelTab>("content");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ next: Selection } | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [history, setHistory] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [width, setWidth] = useState<"desktop" | "phone">("desktop");
  const [newThumbs, setNewThumbs] = useState<Record<string, string>>({});
  const [area, setArea] = useState({ width: 0, height: 0 });
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  /** Plecare deja confirmată: browserul nu mai întreabă a doua oară. */
  const leaving = useRef(false);

  const blockId = selection?.kind === "block" ? selection.id : null;
  const index = doc.blocks.findIndex((block) => block.id === blockId);
  const block = doc.blocks[index];
  const definition = definitions.find((one) => one.type === block?.type);
  const formDirty = block !== undefined && form !== null && isDirty(block, form);
  const titleDirty = title.trim() !== doc.title;
  const dirty = formDirty || titleDirty;
  const changed = doc.status === "published" && (doc.hasUnpublishedChanges || dirty);

  const env: FieldEnvironment = {
    options: props.options,
    thumbs: { ...doc.thumbs, ...newThumbs },
    setThumb: (mediaId, url) => setNewThumbs((current) => ({ ...current, [mediaId]: url })),
    canPickMedia: props.canPickMedia,
    canWrite,
  };

  const send = useCallback((message: EditorMessage) => {
    frame.current?.contentWindow?.postMessage(message, window.location.origin);
  }, []);

  const show = (current: Selection) =>
    send({
      source: EDITOR_SOURCE,
      type: "show",
      blockId: current?.kind === "block" ? current.id : null,
      fields: current?.kind === "block" ? current.highlight : [],
      scroll: current?.kind === "block" && current.scroll,
    });

  /** Schimbă selecția; ce era neaplicat cere întâi confirmare. */
  const select = (next: Selection) => {
    const same = next?.kind === "block" && next.id === blockId;
    if (formDirty && !same) {
      setPending({ next });
      return;
    }
    commit(next, same);
  };

  const commit = (next: Selection, same = false) => {
    setSelection(next);
    if (!same) {
      const chosen = next?.kind === "block" ? doc.blocks.find((one) => one.id === next.id) : null;
      setForm(chosen ? formOf(chosen) : null);
      setErrors({});
      setTab("content");
    }
    show(next);
  };

  const fromFrame = (picked: FrameSelection) => {
    setNotice("");
    if (phone) setSheet(true);
    if (picked.title) {
      select(null);
      window.setTimeout(() => document.getElementById("editor-page-title")?.focus(), 0);
      return;
    }
    const known = picked.blockId && doc.blocks.some((one) => one.id === picked.blockId);
    if (!known) {
      // conținutul pus de magazin (formularul, lucrările) sau ceva din afara paginii
      const elsewhere: Elsewhere | undefined = picked.blockId
        ? { kind: props.placement === "works" ? "works" : "contact" }
        : picked.elsewhere;
      if (elsewhere) select({ kind: "elsewhere", elsewhere });
      return;
    }
    const fields = picked.fields ?? [];
    select(
      selectBlock(picked.blockId as string, {
        view: clickedView({ fields, item: picked.item }),
        elsewhere: picked.elsewhere,
        highlight: fields.length > 0 ? fields : picked.item ? [picked.item] : [],
        scroll: false,
      }),
    );
  };

  // mesajele din cadru văd mereu starea de acum, fără să reabonăm la fiecare tastă
  const handlers = useRef({ ready: () => {}, select: fromFrame });
  handlers.current = { ready: () => show(selection), select: fromFrame };

  useEffect(() => {
    const onMessage = (event: MessageEvent<FrameMessage>) => {
      if (event.origin !== window.location.origin) return;
      if (event.source !== frame.current?.contentWindow) return;
      const message = event.data;
      if (message?.source !== FRAME_SOURCE) return;
      if (message.type === "ready") handlers.current.ready();
      else handlers.current.select(message.selection);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    const node = stage.current;
    if (!node) return;
    const observer = new ResizeObserver(() =>
      setArea({ width: node.clientWidth, height: node.clientHeight }),
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      if (!leaving.current) event.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  // pe calculator, câmpul elementului apăsat primește focusul; pe telefon nu, ca să nu sară tastatura
  const viewKey = selection?.kind === "block" ? `${selection.id}:${selection.highlight}` : "";
  useEffect(() => {
    if (!viewKey || phone) return;
    panel.current
      ?.querySelector<HTMLElement>("fieldset :is(input, textarea, [contenteditable='true'])")
      ?.focus({ preventScroll: true });
  }, [viewKey, phone]);

  /** Ciorna proaspătă de pe server: ecranul și pagina arată exact ce e salvat. */
  const accept = (state: EditorState, next: Selection = selection) => {
    setDoc(state);
    setTitle(state.title);
    setErrors({});
    const chosen = next?.kind === "block" ? state.blocks.find((one) => one.id === next.id) : null;
    const kept = next?.kind === "block" && !chosen ? null : next;
    setSelection(kept);
    setForm(chosen ? formOf(chosen) : null);
    send({ source: EDITOR_SOURCE, type: "refresh" });
    show(kept);
  };

  type Failure = { code: string; message?: string | undefined; fields?: Record<string, string> };

  const fail = (failure: Failure, sent: readonly EditorBlock[] = doc.blocks) => {
    setConflict(failure.code === "CMS_DRAFT_CONFLICT");
    const fields = failure.fields ?? {};
    const paths = Object.keys(fields);
    if (paths.length === 0) {
      setProblem(failure.message ?? m.generic);
      return;
    }
    setErrors(fields);
    setProblem(`${m.fix} ${Object.values(fields)[0] ?? ""}`.trim());
    // eroarea poate fi la altă secțiune decât cea deschisă
    const broken = sent[Number(/^blocks\.(\d+)\./.exec(paths[0] ?? "")?.[1])];
    if (broken && broken.id !== blockId) {
      setSelection(selectBlock(broken.id));
      setForm(formOf(broken));
    }
    focusFirstError(panel.current);
  };

  /** O acțiune pe server, cu indicator și erori; `null` = nu a mers. */
  const run = async <R extends { ok: boolean }>(
    action: () => Promise<R>,
    sent?: readonly EditorBlock[],
  ): Promise<Extract<R, { ok: true }> | null> => {
    setBusy(true);
    setProblem(null);
    setNotice("");
    try {
      const result = await action();
      if (result.ok) return result as Extract<R, { ok: true }>;
      fail(result as unknown as Failure, sent);
      return null;
    } catch {
      setProblem(m.generic);
      return null;
    } finally {
      setBusy(false);
    }
  };

  /** Secțiunile, cu ce e scris în formularul deschis, ca o operație pe altă secțiune să nu piardă nimic. */
  const current = (): EditorBlock[] =>
    doc.blocks.map((one) => (one.id === blockId && form ? applyForm(one, form) : one));

  const save = async (blocks: EditorBlock[], next: Selection = selection) => {
    const result = await run(
      () =>
        saveEditedBlocks({
          id: pageId,
          blocks,
          baseStamp: doc.stamp,
          ...(titleDirty && { title }),
        }),
      blocks,
    );
    if (!result) return null;
    accept(result.state, next);
    setNotice(m.applied);
    return result.state;
  };

  const apply = async (nextForm?: BlockForm, view?: ClickedView | null) => {
    const blocks = nextForm
      ? doc.blocks.map((one) => (one.id === blockId ? applyForm(one, nextForm) : one))
      : current();
    const next =
      selection?.kind === "block" && view !== undefined
        ? { ...selection, view, highlight: [], scroll: false }
        : selection;
    await save(blocks, next);
  };

  const actions = {
    onOpen: (id: string) => select(selectBlock(id)),
    onMove: (id: string, delta: number) => {
      const blocks = current();
      void save(
        moveAt(
          blocks,
          blocks.findIndex((one) => one.id === id),
          delta,
        ),
      );
    },
    onToggleHidden: (id: string) =>
      void save(current().map((one) => (one.id === id ? withHidden(one, !one.hidden) : one))),
    onCopy: (id: string) => {
      const blocks = current();
      const original = blocks.find((one) => one.id === id);
      if (original) void save(insertAfter(blocks, id, copyBlock(original, newBlockId())));
    },
    onRemove: (id: string) => setConfirm({ kind: "remove", id }),
    onAdd: (type: BlockType) => {
      const chosen = definitions.find((one) => one.type === type);
      if (!chosen) return;
      const added: EditorBlock = {
        id: newBlockId(),
        type,
        data: structuredClone(chosen.defaults),
      };
      void save(insertAfter(current(), null, added), selectBlock(added.id));
    },
  };

  const publish = async () => {
    let stamp = doc.stamp;
    if (dirty) {
      const saved = await save(current());
      if (!saved) return;
      stamp = saved.stamp;
    }
    const result = await run(() => publishEditedPage({ id: pageId, baseStamp: stamp }));
    if (!result) return;
    accept(result.state);
    setNotice(m.published);
  };

  const restore = async (number: number) => {
    setHistory(false);
    const result = await run(() =>
      restoreEditedRevision({ id: pageId, number, baseStamp: doc.stamp }),
    );
    if (!result) return;
    accept(result.state, null);
    setNotice(
      result.missing.length === 0
        ? m.history.loaded
        : m.history.loadedMissing(
            result.missing
              .map((one) =>
                m.history.missingItem(
                  one.filename,
                  content.blocks[one.blockType as BlockType]?.name ?? one.blockType,
                ),
              )
              .join(", "),
          ),
    );
  };

  const runConfirmed = async () => {
    const chosen = confirm;
    setConfirm(null);
    if (chosen?.kind === "leave") {
      leaving.current = true;
      router.push("/admin/editor");
      return;
    }
    if (chosen?.kind === "remove") {
      await save(
        current().filter((one) => one.id !== chosen.id),
        chosen.id === blockId ? null : selection,
      );
      return;
    }
    if (chosen?.kind === "discard") {
      const result = await run(() => discardEditedDraft({ id: pageId, baseStamp: doc.stamp }));
      if (!result) return;
      accept(result.state, null);
      setNotice(m.discarded);
    }
  };

  const state =
    doc.status !== "published"
      ? { label: m.stateDraft, variant: "warning" as const }
      : changed
        ? { label: m.stateChanged, variant: "warning" as const }
        : { label: m.stateLive, variant: "success" as const };
  const publishDisabled = busy || !canWrite || (doc.status === "published" && !changed);
  const removing =
    confirm?.kind === "remove" ? doc.blocks.find((one) => one.id === confirm.id) : undefined;

  const panelBody =
    selection?.kind === "block" && block && definition && form ? (
      <SectionPanel
        key={block.id}
        type={block.type}
        index={index}
        definition={definition}
        form={form}
        onForm={(next) => {
          setNotice("");
          setForm(next);
        }}
        view={selection.view}
        onView={(view) => setSelection({ ...selection, view })}
        tab={tab}
        onTab={setTab}
        elsewhere={selection.elsewhere}
        errors={errors}
        env={env}
        canWrite={canWrite}
        busy={busy}
        dirty={formDirty}
        onApply={(next, view) => void apply(next, view)}
        onUndo={() => {
          setForm(formOf(block));
          setErrors({});
          setProblem(null);
        }}
        onBack={() => select(null)}
      />
    ) : selection?.kind === "elsewhere" ? (
      <div className="flex flex-col gap-4">
        <ElsewherePanel elsewhere={selection.elsewhere} />
        <div>
          <Button type="button" variant="outline" onClick={() => select(null)}>
            {m.allSections}
          </Button>
        </div>
      </div>
    ) : (
      <div className="flex flex-col gap-4">
        <SectionList
          blocks={doc.blocks}
          types={definitions
            .map((one) => one.type)
            .filter((type) => !props.hiddenTypes.includes(type))}
          canWrite={canWrite}
          busy={busy}
          values={props.textValues}
          title={
            isHome
              ? undefined
              : {
                  value: title,
                  dirty: titleDirty,
                  onChange: setTitle,
                  onApply: () => void save(current()),
                }
          }
          actions={actions}
        />
        <Link
          href={`/admin/continut/pagini/${pageId}`}
          className="inline-flex min-h-11 items-center rounded-sm text-body text-link underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {m.formLink}
        </Link>
      </div>
    );

  const narrow = phone || width === "phone";
  const virtual = phone
    ? area.width
    : narrow
      ? Math.min(PHONE_WIDTH, area.width)
      : Math.max(DESKTOP_WIDTH, area.width);
  const scale = virtual > 0 ? Math.min(1, area.width / virtual) : 1;
  const frameStyle: CSSProperties =
    area.width === 0
      ? { width: "100%", height: "100%" }
      : {
          width: virtual,
          height: area.height / scale,
          left: Math.max(0, (area.width - virtual * scale) / 2),
          transform: `scale(${scale})`,
          transformOrigin: "top left",
        };

  const status = (
    <>
      <p aria-live="polite" role="status" className="text-label text-ink-secondary">
        {notice}
      </p>
      {problem ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-2 rounded-lg bg-tone-problem-bg p-3"
        >
          <p className="text-body text-tone-problem-fg">{problem}</p>
          {conflict ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                leaving.current = true;
                window.location.reload();
              }}
            >
              {m.reload}
            </Button>
          ) : null}
        </div>
      ) : null}
      {canWrite ? null : <p className="text-body">{m.readOnly}</p>}
      {doc.skippedCount > 0 ? (
        <p className="text-body text-tone-warning-fg">{content.editor.skipped(doc.skippedCount)}</p>
      ) : null}
    </>
  );

  const publishButton = (
    <Button type="button" disabled={publishDisabled} onClick={() => void publish()}>
      {busy ? m.publishing : m.publish}
    </Button>
  );
  // pe telefon, variantele și renunțarea sunt butoane-pictogramă, ca bara de jos să stea pe un rând
  const historyButton = (
    <Button
      type="button"
      variant="outline"
      {...(phone && { size: "icon" as const, "aria-label": m.history.button })}
      title={m.history.button}
      onClick={() => setHistory(true)}
    >
      <History aria-hidden="true" className="size-4" />
      {phone ? null : m.history.button}
    </Button>
  );
  const discardButton =
    canWrite && changed ? (
      <Button
        type="button"
        variant="outline"
        {...(phone && { size: "icon" as const, "aria-label": m.discard })}
        title={m.discard}
        onClick={() => setConfirm({ kind: "discard" })}
      >
        <Undo2 aria-hidden="true" className="size-4" />
        {phone ? null : m.discard}
      </Button>
    ) : null;

  return (
    <div data-site-editor className="flex h-dvh flex-col overflow-hidden">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line-subtle px-3 py-2">
        <Link
          href="/admin/editor"
          aria-label={m.back}
          title={m.back}
          onClick={(event) => {
            if (!dirty) return;
            event.preventDefault();
            setConfirm({ kind: "leave" });
          }}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand lg:size-9"
        >
          <ArrowLeft aria-hidden="true" className="size-5" />
        </Link>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <h1 className="min-w-0 truncate text-section">{props.name}</h1>
          <Badge variant={state.variant} data-editor-state>
            {state.label}
          </Badge>
        </div>
        {phone ? null : (
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label={m.widthLabel} className="flex gap-1">
              {(
                [
                  ["desktop", m.desktop, Monitor],
                  ["phone", m.phone, Smartphone],
                ] as const
              ).map(([value, label, Icon]) => (
                <Button
                  key={value}
                  type="button"
                  variant={width === value ? "outline" : "ghost"}
                  aria-pressed={width === value}
                  onClick={() => setWidth(value)}
                >
                  <Icon aria-hidden="true" className="size-4" />
                  {label}
                </Button>
              ))}
            </div>
            {historyButton}
            {discardButton}
            {doc.status === "published" && props.publicPath ? (
              <a
                href={props.publicPath}
                target="_blank"
                rel="noopener"
                className={buttonVariants({ variant: "ghost" })}
              >
                {m.view}
                <ExternalLink aria-hidden="true" className="size-4" />
              </a>
            ) : null}
            {publishButton}
          </div>
        )}
      </header>

      <div className="flex min-h-0 flex-1">
        {phone ? null : (
          <div
            ref={panel}
            data-editor-panel
            className="flex w-88 shrink-0 flex-col gap-3 overflow-y-auto border-r border-line-subtle p-3"
          >
            {status}
            {panelBody}
          </div>
        )}
        <div
          ref={stage}
          className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-surface-subtle"
        >
          <iframe
            ref={frame}
            data-editor-frame
            data-width={narrow ? "phone" : "desktop"}
            title={m.frameTitle(props.name)}
            src={`/admin/editor/${pageId}/cadru`}
            style={frameStyle}
            className="absolute top-0 border-0 bg-surface-page"
          />
        </div>
      </div>

      {phone ? (
        <>
          <div className="flex flex-col gap-2 border-t border-line-subtle p-2">
            {sheet ? null : status}
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={() => setSheet(true)}>
                <LayoutList aria-hidden="true" className="size-4" />
                {m.sectionsShort}
              </Button>
              {historyButton}
              {discardButton}
              <span className="ml-auto">{publishButton}</span>
            </div>
          </div>
          <BottomSheet
            open={sheet}
            onClose={() => setSheet(false)}
            title={m.sections}
            closeLabel={m.close}
          >
            <div ref={panel} data-editor-panel className="flex flex-col gap-3">
              {status}
              {panelBody}
            </div>
          </BottomSheet>
        </>
      ) : null}

      {history ? (
        <HistoryDialog
          pageId={pageId}
          locale={props.locale}
          timeZone={props.timeZone}
          canWrite={canWrite}
          onClose={() => setHistory(false)}
          onRestore={(number) => void restore(number)}
        />
      ) : null}

      {confirm || pending
        ? adminPortal(
            <>
              <ConfirmDialog
                open={confirm !== null}
                title={
                  confirm?.kind === "remove"
                    ? m.removeTitle
                    : confirm?.kind === "leave"
                      ? m.leaveTitle
                      : m.discardTitle
                }
                text={
                  confirm?.kind === "remove"
                    ? m.removeText(removing ? content.blocks[removing.type].name : "")
                    : confirm?.kind === "leave"
                      ? m.leavePage
                      : m.discardText
                }
                confirmLabel={
                  confirm?.kind === "remove"
                    ? m.removeConfirm
                    : confirm?.kind === "leave"
                      ? m.leaveConfirm
                      : m.discardConfirm
                }
                cancelLabel={m.cancel}
                closeLabel={m.close}
                onClose={() => setConfirm(null)}
                onConfirm={() => void runConfirmed()}
              />
              <ConfirmDialog
                open={pending !== null}
                title={m.leaveTitle}
                text={m.leaveText}
                confirmLabel={m.leaveConfirm}
                cancelLabel={m.leaveStay}
                closeLabel={m.close}
                onClose={() => setPending(null)}
                onConfirm={() => {
                  const next = pending?.next ?? null;
                  setPending(null);
                  commit(next);
                }}
              />
            </>,
          )
        : null}
    </div>
  );
}
