"use client";

import {
  EditorContent,
  useEditor,
  useEditorState,
  type Editor,
  type Extensions,
} from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import {
  useEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import { LINK_MESSAGE, isSafeLink } from "@ecom/shared/safe-link";
import { Button, Dialog, Input, Label } from "@ecom/ui";
import { getMessages } from "@/messages";
import { adminPortal } from "./admin-portal";

/**
 * Editorul MINIMAL al blocului «Text liber» (decizia utilizatorului, 2026-12-02): paragraf, două niveluri de titlu, aldin,
 * cursiv, liste, citat, linie și legături. Fără imagini și fără tabele. Independent de editorul descrierii de produs.
 *
 * Comoditate, nu securitate: serverul curăță TOT la salvare și din nou la afișare (aceeași listă albă; legături doar
 * «https://» sau interne). Legătura se scrie într-un dialog al aplicației, nu într-o fereastră a browserului. Bara de
 * unelte e un singur punct de Tab, cu săgeți, Home și End (șablonul «toolbar» din ARIA).
 */

const m = getMessages().admin.content.textEditor;

const extensions = [
  StarterKit.configure({
    code: false,
    codeBlock: false,
    strike: false,
    underline: false,
    heading: { levels: [2, 3] },
    link: {
      openOnClick: false,
      autolink: false,
      linkOnPaste: false,
      isAllowedUri: (url: string) => isSafeLink(url),
    },
  }),
];

export interface TextBlockEditorProps {
  id: string;
  /** HTML-ul de pornire, deja curățat pe server. */
  initialHtml: string;
  /** Eticheta accesibilă a zonei de scris. */
  label: string;
  editable: boolean;
  invalid: boolean;
  describedBy?: string | undefined;
  /** HTML-ul curent; șir gol când editorul e gol. */
  onChange: (html: string) => void;
  /** Extensii în plus (editorul de articol). Lista trebuie să fie constantă. */
  more?: Extensions;
  /** Butoane în plus în bara de unelte, făcute cu `EditorTool`. */
  tools?: ((editor: Editor) => ReactNode) | undefined;
}

export function TextBlockEditor({
  id,
  initialHtml,
  label,
  editable,
  invalid,
  describedBy,
  onChange,
  more,
  tools,
}: TextBlockEditorProps) {
  const editor = useEditor({
    immediatelyRender: false,
    editable,
    content: initialHtml,
    extensions: more ? [...extensions, ...more] : extensions,
    editorProps: {
      attributes: {
        id,
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
        ...(invalid && { "aria-invalid": "true" }),
        ...(describedBy && { "aria-describedby": describedBy }),
        class: "rich-text min-h-40 px-3 py-2 outline-none",
      },
    },
    onUpdate: ({ editor: current }) => onChange(current.isEmpty ? "" : current.getHTML()),
  });

  return (
    <div
      data-text-block-editor
      className="rounded-md border border-line-input bg-surface-page focus-within:ring-2 focus-within:ring-brand"
    >
      {editor && editable ? <Toolbar editor={editor} tools={tools} /> : null}
      <div className="overflow-x-auto">
        <EditorContent editor={editor} />
      </div>
    </div>
  );
}

function toolbarState(editor: Editor) {
  return {
    paragraph: editor.isActive("paragraph"),
    title: editor.isActive("heading", { level: 2 }),
    subtitle: editor.isActive("heading", { level: 3 }),
    bold: editor.isActive("bold"),
    italic: editor.isActive("italic"),
    bulletList: editor.isActive("bulletList"),
    orderedList: editor.isActive("orderedList"),
    blockquote: editor.isActive("blockquote"),
    link: editor.isActive("link"),
    canUndo: editor.can().undo(),
    canRedo: editor.can().redo(),
  };
}

/** Un clic pe un buton al barei nu mută focusul din text (altfel selecția se pierde); de la tastatură, butonul îl primește. */
const keepSelection = (event: MouseEvent) => event.preventDefault();

export function EditorTool({
  children,
  pressed,
  disabled,
  onClick,
}: {
  children: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      data-tool
      disabled={disabled ?? false}
      {...(pressed !== undefined && { "aria-pressed": pressed })}
      className="shrink-0 px-2 aria-pressed:bg-tone-neutral-bg aria-pressed:text-tone-neutral-fg"
      onMouseDown={keepSelection}
      onClick={onClick}
    >
      {children}
    </Button>
  );
}

function Toolbar({
  editor,
  tools: more,
}: {
  editor: Editor;
  tools: TextBlockEditorProps["tools"];
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => toolbarState(current),
  });
  const bar = useRef<HTMLDivElement>(null);
  const active = useRef<HTMLElement | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);

  const tools = (): HTMLButtonElement[] =>
    Array.from(bar.current?.querySelectorAll<HTMLButtonElement>("[data-tool]") ?? []).filter(
      (tool) => !tool.disabled,
    );

  // un singur element al barei intră în ordinea de Tab; celelalte se ajung cu săgeți
  useEffect(() => {
    const list = tools();
    const current = list.find((tool) => tool === active.current) ?? list[0];
    for (const tool of list) tool.tabIndex = tool === current ? 0 : -1;
  });

  const onFocus = (event: FocusEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement;
    if (!target.hasAttribute("data-tool")) return;
    active.current = target;
    for (const tool of tools()) tool.tabIndex = tool === target ? 0 : -1;
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const list = tools();
    const index = list.indexOf(event.target as HTMLButtonElement);
    if (index < 0) return;
    const next =
      event.key === "ArrowRight"
        ? (index + 1) % list.length
        : event.key === "ArrowLeft"
          ? (index - 1 + list.length) % list.length
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? list.length - 1
              : -1;
    if (next < 0) return;
    event.preventDefault();
    list[next]?.focus();
  };

  const chain = () => editor.chain().focus();

  return (
    <div className="border-b border-line-subtle">
      <div
        ref={bar}
        role="toolbar"
        aria-label={m.toolbar}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        className="flex flex-wrap items-center gap-1 p-1"
      >
        <EditorTool pressed={state.paragraph} onClick={() => chain().setParagraph().run()}>
          {m.paragraph}
        </EditorTool>
        <EditorTool pressed={state.title} onClick={() => chain().toggleHeading({ level: 2 }).run()}>
          {m.title}
        </EditorTool>
        <EditorTool
          pressed={state.subtitle}
          onClick={() => chain().toggleHeading({ level: 3 }).run()}
        >
          {m.subtitle}
        </EditorTool>
        <EditorTool pressed={state.bold} onClick={() => chain().toggleBold().run()}>
          {m.bold}
        </EditorTool>
        <EditorTool pressed={state.italic} onClick={() => chain().toggleItalic().run()}>
          {m.italic}
        </EditorTool>
        <EditorTool pressed={state.bulletList} onClick={() => chain().toggleBulletList().run()}>
          {m.bulletList}
        </EditorTool>
        <EditorTool pressed={state.orderedList} onClick={() => chain().toggleOrderedList().run()}>
          {m.orderedList}
        </EditorTool>
        <EditorTool pressed={state.blockquote} onClick={() => chain().toggleBlockquote().run()}>
          {m.quote}
        </EditorTool>
        <EditorTool onClick={() => chain().setHorizontalRule().run()}>{m.rule}</EditorTool>
        <EditorTool pressed={state.link} onClick={() => setLinkOpen(true)}>
          {m.link}
        </EditorTool>
        <EditorTool
          disabled={!state.link}
          onClick={() => chain().extendMarkRange("link").unsetLink().run()}
        >
          {m.unlink}
        </EditorTool>
        {more?.(editor)}
        <EditorTool disabled={!state.canUndo} onClick={() => chain().undo().run()}>
          {m.undo}
        </EditorTool>
        <EditorTool disabled={!state.canRedo} onClick={() => chain().redo().run()}>
          {m.redo}
        </EditorTool>
      </div>
      {linkOpen ? <LinkDialog editor={editor} onClose={() => setLinkOpen(false)} /> : null}
    </div>
  );
}

/**
 * Dialogul legăturii. Stă în afara formularului paginii (portal) și nu conține `<form>`: un Enter aici aplică legătura,
 * nu salvează pagina.
 */
function LinkDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const current: unknown = editor.getAttributes("link")["href"];
  const [url, setUrl] = useState(typeof current === "string" ? current : "");
  const [invalid, setInvalid] = useState(false);

  const close = () => {
    onClose();
    // focusul și selecția revin în text, ca tastarea următoare să nu ajungă în altă parte
    window.requestAnimationFrame(() => editor.view.focus());
  };

  const apply = () => {
    const href = url.trim();
    if (!isSafeLink(href)) {
      setInvalid(true);
      return;
    }
    if (editor.state.selection.empty && !editor.isActive("link")) {
      editor
        .chain()
        .insertContent({ type: "text", text: href, marks: [{ type: "link", attrs: { href } }] })
        .run();
    } else {
      editor.chain().extendMarkRange("link").setLink({ href }).run();
    }
    close();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    apply();
  };

  return adminPortal(
    <Dialog open onClose={close} title={m.linkTitle} closeLabel={m.close} className="max-w-lg">
      <div className="flex flex-col gap-1">
        <Label htmlFor="text-link-url">{m.linkAddress}</Label>
        <Input
          id="text-link-url"
          value={url}
          inputMode="url"
          maxLength={500}
          onKeyDown={onKeyDown}
          onChange={(event) => {
            setUrl(event.target.value);
            setInvalid(false);
          }}
          aria-invalid={invalid || undefined}
          aria-describedby="text-link-help"
        />
        <p
          id="text-link-help"
          role={invalid ? "alert" : undefined}
          className={invalid ? "text-label text-tone-problem-fg" : "text-label text-ink-secondary"}
        >
          {LINK_MESSAGE}
        </p>
      </div>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" onClick={close}>
          {m.cancel}
        </Button>
        <Button type="button" onClick={apply}>
          {m.linkApply}
        </Button>
      </div>
    </Dialog>,
  );
}
