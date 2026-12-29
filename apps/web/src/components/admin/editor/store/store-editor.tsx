"use client";

import {
  ArrowLeft,
  ExternalLink,
  History,
  Monitor,
  Smartphone,
  SlidersHorizontal,
  Undo2,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { ChromeField, MenuKey } from "@ecom/core";
import {
  Badge,
  BottomSheet,
  Button,
  Dialog,
  Label,
  Select,
  buttonVariants,
  useIsPhone,
} from "@ecom/ui";
import {
  discardStoreDraft,
  publishStore,
  restoreStore,
  revertStorePart,
  saveStoreChrome,
  saveStoreMenu,
  saveStoreText,
} from "@/app/(preview)/admin/editor/magazin/actions";
import { adminPortal } from "@/components/admin/content/admin-portal";
import { ConfirmDialog } from "@/components/admin/content/confirm-dialog";
import type { FieldErrors } from "@/components/admin/content/field-error";
import { PREVIEW_PARAM, STORE_EDITING_PATH } from "@/lib/editor-paths";
import type { StoreEditorState } from "@/lib/store-editor-state";
import { getMessages } from "@/messages";
import { textHash } from "@/messages/editable/marks";
import { ChromePanel } from "./chrome-panel";
import { addHoverStyle, pickAt, type Picked } from "./frame-picking";
import { StoreHistoryDialog } from "./history-dialog";
import { MenusPanel } from "./menus-panel";
import { TextList } from "./text-list";
import { TextForm } from "./text-panel";
import type { EditorText } from "./types";

const m = getMessages().admin.storeEditor;
const editor = getMessages().admin.siteEditor;
const menusText = getMessages().admin.content.menus;

const DESKTOP_WIDTH = 1280;
const PHONE_WIDTH = 390;
const TABS = ["text", "all", "menus", "chrome"] as const;
type Tab = (typeof TABS)[number];
type Mode = "edit" | "browse";

/** Ce se poate alege în pagină: un text, un meniu sau un câmp de antet ori subsol. */
type Part =
  | { kind: "text"; key: string }
  | { kind: "menu"; key: MenuKey }
  | { kind: "chrome"; field: ChromeField };

export interface StoreEditorProps {
  initial: StoreEditorState;
  texts: readonly EditorText[];
  theme: keyof typeof m.themes;
  pages: readonly { id: keyof typeof m.pages; path: string }[];
  canWrite: boolean;
  canChangeSettings: boolean;
  canPickMedia: boolean;
  blog: boolean;
  locale: string;
  timeZone: string;
}

const withPreview = (path: string): string => {
  const url = new URL(path, window.location.origin);
  url.searchParams.set(PREVIEW_PARAM, "1");
  return `${url.pathname}${url.search}${url.hash}`;
};

const shorten = (value: string): string =>
  value.length > 48 ? `${value.slice(0, 47).trimEnd()}…` : value;

type Failure = { code?: string; message?: string | undefined; fields?: Record<string, string> };
type Result = { ok: boolean; state?: StoreEditorState } & Failure;

export function StoreEditor(props: StoreEditorProps) {
  const { canWrite, canChangeSettings } = props;
  const router = useRouter();
  const phone = useIsPhone();
  const [doc, setDoc] = useState(props.initial);
  const [tab, setTab] = useState<Tab>("text");
  const [mode, setMode] = useState<Mode>("edit");
  const [selected, setSelected] = useState<string | null>(null);
  const [several, setSeveral] = useState<Part[]>([]);
  const [typed, setTyped] = useState<string | null>(null);
  const [textError, setTextError] = useState<string>();
  const [menuErrors, setMenuErrors] = useState<Record<string, FieldErrors>>({});
  const [chromeError, setChromeError] = useState<{ field: string; message: string } | null>(null);
  const [dirtyParts, setDirtyParts] = useState<ReadonlySet<string>>(new Set());
  const [notice, setNotice] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [history, setHistory] = useState(false);
  const [confirm, setConfirm] = useState<"discard" | "leave" | null>(null);
  const [conflicting, setConflicting] = useState(false);
  const [pendingText, setPendingText] = useState<string | null>(null);
  const [width, setWidth] = useState<"desktop" | "phone">("desktop");
  const [page, setPage] = useState("/");
  const [armed, setArmed] = useState(false);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const attached = useRef(new WeakSet<Document>());
  const scroll = useRef<number | null>(null);
  const forced = useRef("");
  const leaving = useRef(false);

  const byKey = useMemo(
    () => new Map(props.texts.map((entry) => [entry.key, entry])),
    [props.texts],
  );
  const byHash = useMemo(() => {
    const parts = new Map<number, Part>();
    for (const { key } of props.texts) parts.set(textHash(key), { kind: "text", key });
    for (const { key } of props.initial.menus) {
      parts.set(textHash(`menu:${key}`), { kind: "menu", key });
    }
    for (const field of Object.keys(props.initial.chrome) as ChromeField[]) {
      parts.set(textHash(`chrome:${field}`), { kind: "chrome", field });
    }
    return parts;
  }, [props.texts, props.initial]);

  const entry = selected ? byKey.get(selected) : undefined;
  const current = entry ? (doc.texts[entry.key] ?? entry.original) : "";
  const value = typed ?? current;
  const textDirty = entry !== undefined && typed !== null && typed !== current;
  const dirty = textDirty || dirtyParts.size > 0;

  const markDirty = useCallback((part: string, on: boolean) => {
    setDirtyParts((parts) => {
      if (parts.has(part) === on) return parts;
      const next = new Set(parts);
      if (on) next.add(part);
      else next.delete(part);
      return next;
    });
  }, []);

  /* ---------- cadrul cu magazinul ---------- */

  useEffect(() => {
    // fără modul de editare pornit, cadrul arată varianta publică
    void fetch(STORE_EDITING_PATH, { method: "POST" })
      .catch(() => undefined)
      .finally(() => setArmed(true));
  }, []);

  const openText = (key: string) => {
    setSelected(key);
    setTyped(null);
    setTextError(undefined);
    setSeveral([]);
    setTab("text");
  };

  const chooseText = (key: string) => {
    if (textDirty && key !== selected) return setPendingText(key);
    openText(key);
  };

  const focusLater = (selector: string) =>
    window.setTimeout(() => {
      const node = document.querySelector<HTMLElement>(selector);
      node?.scrollIntoView({ block: "nearest" });
      node?.querySelector<HTMLElement>("input, textarea, button")?.focus({ preventScroll: true });
    }, 0);

  const openPart = (part: Part) => {
    setSeveral([]);
    if (part.kind === "text") return chooseText(part.key);
    if (part.kind === "menu") {
      setTab("menus");
      focusLater(`[data-menu="${part.key}"]`);
      return;
    }
    setTab("chrome");
    focusLater(`[data-chrome-field="${part.field}"]`);
  };

  const onPicked = (picked: Picked) => {
    setNotice("");
    setProblem(null);
    if (phone) setSheet(true);
    if (picked.logo) return openPart({ kind: "chrome", field: "logoMediaId" });
    const parts = picked.hashes
      .map((hash) => byHash.get(hash))
      .filter((part): part is Part => part !== undefined);
    const only = parts.length === 1 ? parts[0] : undefined;
    if (only) return openPart(only);
    if (textDirty) {
      // ce e scris rămâne; întâi se aplică sau se renunță
      setTab("text");
      setNotice(editor.leaveText);
      return;
    }
    setSelected(null);
    setSeveral(parts);
    setTab("text");
    if (parts.length === 0) setNotice(m.notText);
  };

  // ascultătorii din cadru văd mereu starea de acum
  const live = useRef({ mode, onPicked });
  live.current = { mode, onPicked };

  const attach = useCallback(() => {
    const win = frame.current?.contentWindow;
    const inner = win?.document;
    if (!win || !inner?.body || attached.current.has(inner)) return;
    attached.current.add(inner);
    addHoverStyle(inner);

    const stop = (event: Event) => {
      event.preventDefault();
      event.stopPropagation();
    };
    win.addEventListener(
      "click",
      (event) => {
        const target = event.target as Element;
        if (live.current.mode === "edit") {
          stop(event);
          live.current.onPicked(pickAt(target));
          return;
        }
        // navigarea trece prin încărcare completă, ca pagina următoare să vină tot cu ciorna
        const link = target.closest?.("a[href]") as HTMLAnchorElement | null;
        if (!link) return;
        const url = new URL(link.href, win.location.href);
        if (url.origin !== win.location.origin) return stop(event);
        if (url.pathname === win.location.pathname && url.hash) return;
        stop(event);
        win.location.assign(withPreview(`${url.pathname}${url.search}${url.hash}`));
      },
      true,
    );
    win.addEventListener(
      "submit",
      (event) => {
        if (live.current.mode === "edit") stop(event);
      },
      true,
    );
    let hovered: Element | null = null;
    inner.addEventListener("mouseover", (event) => {
      hovered?.removeAttribute("data-editor-hover");
      hovered = live.current.mode === "edit" ? (event.target as Element) : null;
      hovered?.setAttribute("data-editor-hover", "");
    });
    if (scroll.current !== null) {
      win.scrollTo(0, scroll.current);
      scroll.current = null;
    }
  }, []);

  // navigarea din pagină (fără încărcare) poate scăpa parametrul previzualizării: se pune la loc
  useEffect(() => {
    const timer = window.setInterval(() => {
      const win = frame.current?.contentWindow;
      if (!win) return;
      try {
        const { href, pathname, search } = win.location;
        if (href.startsWith("about:") || win.document.readyState === "loading") return;
        const outside = pathname.startsWith("/admin") || pathname.startsWith("/api");
        const path = `${pathname}${search}`;
        if (outside || new URLSearchParams(search).has(PREVIEW_PARAM)) return attach();
        // o redirecționare care scoate parametrul nu se reia la nesfârșit
        if (forced.current === path) return attach();
        forced.current = path;
        win.location.replace(withPreview(path));
      } catch {
        // altă origine: nu avem ce face în ea
      }
    }, 300);
    return () => window.clearInterval(timer);
  }, [attach]);

  const reload = () => {
    const win = frame.current?.contentWindow;
    if (!win) return;
    scroll.current = win.scrollY;
    win.location.reload();
  };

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

  /* ---------- scrieri ---------- */

  const run = async (action: () => Promise<Result>): Promise<Result | null> => {
    setBusy(true);
    setProblem(null);
    setNotice("");
    setTextError(undefined);
    setMenuErrors({});
    setChromeError(null);
    try {
      const result = await action();
      if (result.state) {
        const changed = result.state.version !== doc.version;
        setDoc(result.state);
        if (changed) reload();
      }
      return result;
    } catch {
      setProblem(editor.generic);
      return null;
    } finally {
      setBusy(false);
    }
  };

  const report = (failure: Failure) => {
    const first = Object.values(failure.fields ?? {})[0];
    setProblem(first ?? failure.message ?? editor.generic);
  };

  const applyText = async (next: string | null) => {
    if (!entry) return;
    const result = await run(() =>
      saveStoreText({ key: entry.key, value: next, version: doc.version }),
    );
    if (!result) return;
    if (!result.ok) {
      const message = result.fields?.["value"];
      if (message) setTextError(message);
      else report(result);
      return;
    }
    setTyped(null);
    setNotice(editor.applied);
  };

  const applyMenu = async (key: string, items: Record<string, unknown>[]): Promise<boolean> => {
    const result = await run(() => saveStoreMenu({ key, items, version: doc.version }));
    if (!result) return false;
    if (!result.ok) {
      setMenuErrors({ [key]: result.fields ?? {} });
      report(result);
      return false;
    }
    setNotice(editor.applied);
    return true;
  };

  const applyChrome = async (field: ChromeField, next: string | null): Promise<boolean> => {
    const result = await run(() => saveStoreChrome({ field, value: next, version: doc.version }));
    if (!result) return false;
    if (!result.ok) {
      const message = result.fields?.["value"];
      if (message) setChromeError({ field, message });
      else report(result);
      return false;
    }
    setNotice(editor.applied);
    return true;
  };

  const revertPart = async (part: string) => {
    const result = await run(() => revertStorePart({ part, version: doc.version }));
    if (result && !result.ok) report(result);
    else if (part === `text:${selected}`) setTyped(null);
  };

  const publish = async (overwrite: boolean, version = doc.version) => {
    setConflicting(false);
    const result = await run(() => publishStore({ version, overwrite }));
    if (!result) return;
    if (!result.ok) {
      if (result.code === "CMS_DRAFT_CONFLICT" && result.state?.conflicts.length) {
        setConflicting(true);
        return;
      }
      report(result);
      return;
    }
    setNotice(m.published);
  };

  /** Renunță la părțile din editor care s-au schimbat în alt loc, apoi publică restul. */
  const keepTheirs = async () => {
    setConflicting(false);
    let version = doc.version;
    for (const part of doc.conflicts) {
      const result = await run(() => revertStorePart({ part, version }));
      if (!result?.ok || !result.state) {
        if (result) report(result);
        return;
      }
      version = result.state.version;
    }
    await publish(false, version);
  };

  const restore = async (number: number) => {
    setHistory(false);
    const result = await run(() => restoreStore({ number, version: doc.version }));
    if (!result) return;
    if (!result.ok) return report(result);
    setTyped(null);
    const lost = (result as Result & { lostMedia?: string[] }).lostMedia ?? [];
    setNotice(lost.length === 0 ? editor.history.loaded : m.lostMedia(lost.join(", ")));
  };

  const discard = async () => {
    setConfirm(null);
    const result = await run(() => discardStoreDraft({ version: doc.version }));
    if (!result) return;
    if (!result.ok) return report(result);
    setTyped(null);
    setNotice(editor.discarded);
  };

  /* ---------- desen ---------- */

  const partName = (part: string): string => {
    const at = part.indexOf(":");
    const kind = part.slice(0, at);
    const name = part.slice(at + 1);
    if (kind === "menu") return m.partMenu(menusText.names[name as MenuKey]);
    if (kind === "chrome") return m.fields[name as ChromeField];
    return m.partText(shorten(doc.texts[name] ?? byKey.get(name)?.original ?? name));
  };

  const partKey = (part: Part): string =>
    part.kind === "chrome" ? `chrome:${part.field}` : `${part.kind}:${part.key}`;

  const changes = doc.changes.length;
  const publishDisabled = busy || !canWrite || changes === 0 || dirty;

  const status = (
    <>
      <p aria-live="polite" role="status" className="text-label text-ink-secondary">
        {notice}
      </p>
      {problem ? (
        <p
          role="alert"
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {problem}
        </p>
      ) : null}
      {canWrite ? null : <p className="text-body">{m.readOnly}</p>}
    </>
  );

  const panelBody = (
    <div className="flex flex-col gap-3">
      {status}
      {changes > 0 ? (
        <details data-store-changes className="rounded-lg bg-surface-subtle p-2">
          <summary className="min-h-11 cursor-pointer content-center text-body">
            {`${m.changes(changes)} · ${m.showChanges}`}
          </summary>
          <ul className="flex flex-col gap-1 pt-2">
            {doc.changes.map((part) => (
              <li key={part} data-change={part} className="flex items-center gap-2">
                <span className="min-w-0 flex-1 text-label">{partName(part)}</span>
                {canWrite ? (
                  <Button
                    type="button"
                    variant="ghost"
                    disabled={busy}
                    aria-label={m.revertNamed(partName(part))}
                    onClick={() => void revertPart(part)}
                  >
                    {m.revertOne}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          {dirty ? <p className="text-label text-tone-warning-fg">{m.applyFirst}</p> : null}
        </details>
      ) : null}
      <div role="group" aria-label={m.tabsLabel} className="grid grid-cols-2 gap-1">
        {TABS.map((name) => (
          <Button
            key={name}
            type="button"
            variant={tab === name ? "outline" : "ghost"}
            aria-pressed={tab === name}
            onClick={() => setTab(name)}
          >
            {m.tabs[name]}
          </Button>
        ))}
      </div>
      <div className={tab === "text" ? "flex flex-col gap-3" : "hidden"}>
        {entry ? (
          <TextForm
            entry={entry}
            value={value}
            current={current}
            unpublished={doc.changes.includes(`text:${entry.key}`)}
            error={textError}
            busy={busy}
            canWrite={canWrite}
            onValue={(next) => {
              setTyped(next);
              setTextError(undefined);
              setNotice("");
            }}
            onApply={() => void applyText(value)}
            onOriginal={() => void applyText(null)}
          />
        ) : several.length > 0 ? (
          <div data-text-choices className="flex flex-col gap-2">
            <p className="text-body">{m.severalTitle}</p>
            {several.map((part) => (
              <Button
                key={partKey(part)}
                type="button"
                variant="outline"
                className="h-auto justify-start whitespace-normal py-2 text-left"
                onClick={() => openPart(part)}
              >
                {partName(partKey(part))}
              </Button>
            ))}
          </div>
        ) : (
          <p className="text-body">{m.pickHelp}</p>
        )}
      </div>
      <div className={tab === "all" ? "" : "hidden"}>
        <TextList texts={props.texts} values={doc.texts} onChoose={chooseText} />
      </div>
      <div className={tab === "menus" ? "" : "hidden"}>
        <MenusPanel
          menus={doc.menus}
          version={doc.version}
          blog={props.blog}
          canWrite={canWrite}
          busy={busy}
          errors={menuErrors}
          onApply={applyMenu}
          onDirty={(key, on) => markDirty(`menu:${key}`, on)}
        />
      </div>
      <div className={tab === "chrome" ? "" : "hidden"}>
        <ChromePanel
          values={doc.chrome}
          theme={props.theme}
          thumbs={doc.thumbs}
          canWrite={canWrite && canChangeSettings}
          canPickMedia={props.canPickMedia}
          busy={busy}
          error={chromeError}
          onApply={applyChrome}
          onDirty={(field, on) => markDirty(`chrome:${field}`, on)}
        />
      </div>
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

  const modeSwitch = (
    <div role="group" aria-label={m.modeLabel} className="flex gap-1">
      {(["edit", "browse"] as const).map((name) => (
        <Button
          key={name}
          type="button"
          variant={mode === name ? "outline" : "ghost"}
          aria-pressed={mode === name}
          onClick={() => setMode(name)}
        >
          {name === "edit" ? m.modeEdit : m.modeBrowse}
        </Button>
      ))}
    </div>
  );

  const pageSelect = (
    <div className="flex min-w-0 items-center gap-2">
      <Label htmlFor="store-page" className="sr-only">
        {m.pageLabel}
      </Label>
      <Select
        id="store-page"
        value={page}
        onChange={(event) => {
          setPage(event.target.value);
          forced.current = "";
          frame.current?.contentWindow?.location.assign(withPreview(event.target.value));
        }}
      >
        {props.pages.map((one) => (
          <option key={one.id} value={one.path}>
            {m.pages[one.id]}
          </option>
        ))}
      </Select>
    </div>
  );

  const publishButton = (
    <Button
      type="button"
      disabled={publishDisabled}
      onClick={() => (doc.conflicts.length > 0 ? setConflicting(true) : void publish(false))}
    >
      {busy ? editor.publishing : editor.publish}
    </Button>
  );
  const historyButton = (
    <Button
      type="button"
      variant="outline"
      {...(phone && { size: "icon" as const, "aria-label": editor.history.button })}
      title={editor.history.button}
      onClick={() => setHistory(true)}
    >
      <History aria-hidden="true" className="size-4" />
      {phone ? null : editor.history.button}
    </Button>
  );
  const discardButton =
    canWrite && changes > 0 ? (
      <Button
        type="button"
        variant="outline"
        {...(phone && { size: "icon" as const, "aria-label": editor.discard })}
        title={editor.discard}
        onClick={() => setConfirm("discard")}
      >
        <Undo2 aria-hidden="true" className="size-4" />
        {phone ? null : editor.discard}
      </Button>
    ) : null;

  return (
    <div data-store-editor className="flex h-dvh flex-col overflow-hidden">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-line-subtle px-3 py-2">
        <Link
          href="/admin/editor"
          aria-label={editor.back}
          title={editor.back}
          onClick={(event) => {
            if (!dirty) return;
            event.preventDefault();
            setConfirm("leave");
          }}
          className="inline-flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand lg:size-9"
        >
          <ArrowLeft aria-hidden="true" className="size-5" />
        </Link>
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <h1 className="min-w-0 truncate text-section">{m.title}</h1>
          <Badge variant={changes > 0 ? "warning" : "success"} data-editor-state>
            {changes > 0 ? editor.stateChanged : editor.stateLive}
          </Badge>
        </div>
        {modeSwitch}
        {pageSelect}
        {phone ? null : (
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label={editor.widthLabel} className="flex gap-1">
              {(
                [
                  ["desktop", editor.desktop, Monitor],
                  ["phone", editor.phone, Smartphone],
                ] as const
              ).map(([name, label, Icon]) => (
                <Button
                  key={name}
                  type="button"
                  size="icon"
                  variant={width === name ? "outline" : "ghost"}
                  aria-pressed={width === name}
                  aria-label={label}
                  title={label}
                  onClick={() => setWidth(name)}
                >
                  <Icon aria-hidden="true" className="size-4" />
                </Button>
              ))}
            </div>
            {historyButton}
            {discardButton}
            <a
              href="/"
              target="_blank"
              rel="noopener"
              className={buttonVariants({ variant: "ghost" })}
            >
              {editor.view}
              <ExternalLink aria-hidden="true" className="size-4" />
            </a>
            {publishButton}
          </div>
        )}
      </header>

      {mode === "browse" ? (
        <p className="border-b border-line-subtle px-3 py-2 text-label text-ink-secondary">
          {m.modeBrowseHelp}
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1">
        {phone ? null : (
          <div
            data-editor-panel
            className="flex w-88 shrink-0 flex-col overflow-y-auto border-r border-line-subtle p-3"
          >
            {panelBody}
          </div>
        )}
        <div
          ref={stage}
          className="relative min-h-0 min-w-0 flex-1 overflow-hidden bg-surface-subtle"
        >
          {armed ? (
            <iframe
              ref={frame}
              data-editor-frame
              data-width={narrow ? "phone" : "desktop"}
              title={m.frameTitle}
              src={`/?${PREVIEW_PARAM}=1`}
              onLoad={attach}
              style={frameStyle}
              className="absolute top-0 border-0 bg-surface-page"
            />
          ) : null}
        </div>
      </div>

      {phone ? (
        <>
          <div className="flex flex-col gap-2 border-t border-line-subtle p-2">
            {sheet ? null : status}
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={() => setSheet(true)}>
                <SlidersHorizontal aria-hidden="true" className="size-4" />
                {m.panelShort}
              </Button>
              {historyButton}
              {discardButton}
              <span className="ml-auto">{publishButton}</span>
            </div>
          </div>
          <BottomSheet
            open={sheet}
            onClose={() => setSheet(false)}
            title={m.panelShort}
            closeLabel={editor.close}
            keepMounted
          >
            <div data-editor-panel>{panelBody}</div>
          </BottomSheet>
        </>
      ) : null}

      {history ? (
        <StoreHistoryDialog
          locale={props.locale}
          timeZone={props.timeZone}
          canWrite={canWrite}
          onClose={() => setHistory(false)}
          onRestore={(number) => void restore(number)}
        />
      ) : null}

      {confirm || conflicting || pendingText
        ? adminPortal(
            <>
              <ConfirmDialog
                open={confirm !== null}
                title={confirm === "leave" ? editor.leaveTitle : editor.discardTitle}
                text={confirm === "leave" ? editor.leavePage : m.discardText}
                confirmLabel={confirm === "leave" ? editor.leaveConfirm : editor.discardConfirm}
                cancelLabel={editor.cancel}
                closeLabel={editor.close}
                onClose={() => setConfirm(null)}
                onConfirm={() => {
                  if (confirm !== "leave") return void discard();
                  leaving.current = true;
                  router.push("/admin/editor");
                }}
              />
              <ConfirmDialog
                open={pendingText !== null}
                title={editor.leaveTitle}
                text={editor.leaveText}
                confirmLabel={editor.leaveConfirm}
                cancelLabel={editor.leaveStay}
                closeLabel={editor.close}
                onClose={() => setPendingText(null)}
                onConfirm={() => {
                  if (pendingText) openText(pendingText);
                  setPendingText(null);
                }}
              />
              <Dialog
                open={conflicting}
                onClose={() => setConflicting(false)}
                title={m.publishConflictTitle}
                closeLabel={editor.close}
                className="max-w-lg"
              >
                <p className="text-body">{m.publishConflictText}</p>
                <ul data-conflicts className="list-disc pl-5 text-body">
                  {doc.conflicts.map((part) => (
                    <li key={part}>{partName(part)}</li>
                  ))}
                </ul>
                <div className="flex flex-wrap justify-end gap-2">
                  <Button type="button" variant="outline" onClick={() => setConflicting(false)}>
                    {editor.cancel}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => void keepTheirs()}>
                    {m.keepTheirs}
                  </Button>
                  <Button type="button" onClick={() => void publish(true)}>
                    {m.keepMine}
                  </Button>
                </div>
              </Dialog>
            </>,
          )
        : null}
    </div>
  );
}
