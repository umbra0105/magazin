"use client";

import Image from "@tiptap/extension-image";
import type { Editor, Extensions } from "@tiptap/react";
import { useState, type KeyboardEvent } from "react";
import { Button, Dialog, Input, Label } from "@ecom/ui";
import { describeBlogImages } from "@/app/(admin)/admin/continut/blog/actions";
import { MediaPicker } from "@/components/admin/media/media-picker";
import { getMessages } from "@/messages";
import { adminPortal } from "./admin-portal";
import { EditorTool, TextBlockEditor, type TextBlockEditorProps } from "./text-block-editor";

const m = getMessages().admin.blog;
const common = getMessages().admin.content.textEditor;

/**
 * Editorul unui articol (Faza 16c): editorul «Text liber» plus imagini DOAR din biblioteca media. O imagine se recunoaște
 * după `data-media-id`; una lipită din altă parte se ignoră. `src` e doar previzualizare: serverul păstrează id-ul.
 */
const LibraryImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      mediaId: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute("data-media-id"),
        renderHTML: (attributes: Record<string, unknown>) =>
          typeof attributes["mediaId"] === "string"
            ? { "data-media-id": attributes["mediaId"] }
            : {},
      },
    };
  },
  parseHTML() {
    return [{ tag: "img[data-media-id]" }];
  },
}).configure({ allowBase64: false, inline: false });

const IMAGES: Extensions = [LibraryImage];

export function ArticleEditor({
  canPickMedia,
  ...props
}: Omit<TextBlockEditorProps, "more" | "tools"> & { canPickMedia: boolean }) {
  return (
    <TextBlockEditor
      {...props}
      more={IMAGES}
      tools={canPickMedia ? (editor) => <ImageTool editor={editor} /> : undefined}
    />
  );
}

interface Chosen {
  id: string;
  src: string;
  alt: string;
}

function ImageTool({ editor }: { editor: Editor }) {
  const [picking, setPicking] = useState(false);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [failed, setFailed] = useState(false);

  const pick = async (ids: string[]) => {
    setPicking(false);
    const first = ids[0];
    if (!first) return;
    try {
      const result = await describeBlogImages({ ids: [first] });
      const image = result.ok ? result.images[0] : undefined;
      if (!image) return setFailed(true);
      setFailed(false);
      setInvalid(false);
      setChosen(image);
    } catch {
      setFailed(true);
    }
  };

  const close = () => {
    setChosen(null);
    window.requestAnimationFrame(() => editor.view.focus());
  };

  const insert = () => {
    if (!chosen) return;
    const alt = chosen.alt.trim();
    if (alt === "") return setInvalid(true);
    editor
      .chain()
      .focus()
      .insertContent({ type: "image", attrs: { src: chosen.src, alt, mediaId: chosen.id } })
      .run();
    close();
  };

  // dialogul nu are formular: Enter inserează imaginea, nu salvează articolul
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    event.stopPropagation();
    insert();
  };

  return (
    <>
      <EditorTool onClick={() => setPicking(true)}>{m.images.button}</EditorTool>
      {failed ? (
        <span role="alert" className="text-label text-tone-problem-fg">
          {m.images.failed}
        </span>
      ) : null}
      {picking
        ? adminPortal(
            <MediaPicker
              open
              mode="single"
              initialSelectedIds={[]}
              onClose={() => setPicking(false)}
              onConfirm={(ids) => void pick(ids)}
            />,
          )
        : null}
      {chosen
        ? adminPortal(
            <Dialog
              open
              onClose={close}
              title={m.images.dialogTitle}
              closeLabel={common.close}
              className="max-w-lg"
            >
              <div className="flex flex-col gap-1">
                <Label htmlFor="article-image-alt">{m.images.alt}</Label>
                <Input
                  id="article-image-alt"
                  value={chosen.alt}
                  maxLength={300}
                  onKeyDown={onKeyDown}
                  onChange={(event) => {
                    setInvalid(false);
                    setChosen({ ...chosen, alt: event.target.value });
                  }}
                  aria-invalid={invalid || undefined}
                  aria-describedby="article-image-alt-help"
                />
                <p
                  id="article-image-alt-help"
                  role={invalid ? "alert" : undefined}
                  className={
                    invalid ? "text-label text-tone-problem-fg" : "text-label text-ink-secondary"
                  }
                >
                  {invalid ? m.images.altRequired : m.images.altHelp}
                </p>
              </div>
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" onClick={close}>
                  {common.cancel}
                </Button>
                <Button type="button" onClick={insert}>
                  {m.images.insert}
                </Button>
              </div>
            </Dialog>,
          )
        : null}
    </>
  );
}
