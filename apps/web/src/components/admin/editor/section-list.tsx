"use client";

import { ArrowDown, ArrowUp, Copy, Eye, EyeOff, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import type { BlockType } from "@ecom/core";
import { Badge, Button, Input, Label, Select } from "@ecom/ui";
import { blockSummary, type SummaryValues } from "@/lib/block-summary";
import { getMessages } from "@/messages";
import type { EditorBlock } from "./types";

const m = getMessages().admin.siteEditor;
const content = getMessages().admin.content;

export interface SectionActions {
  onOpen: (id: string) => void;
  onMove: (id: string, delta: number) => void;
  onToggleHidden: (id: string) => void;
  onCopy: (id: string) => void;
  onRemove: (id: string) => void;
  onAdd: (type: BlockType) => void;
}

/** Secțiunile paginii, cu butoanele lor și «Adaugă secțiune». */
export function SectionList({
  blocks,
  types,
  canWrite,
  busy,
  title,
  values,
  actions,
}: {
  blocks: readonly EditorBlock[];
  /** Tipurile care se pot adăuga. */
  types: readonly BlockType[];
  canWrite: boolean;
  busy: boolean;
  /** Titlul paginii; lipsește la pagina de start, unde nu se vede. */
  title?:
    | { value: string; dirty: boolean; onChange: (value: string) => void; onApply: () => void }
    | undefined;
  /** Numele magazinului și sloganul, pentru «{magazin}» și «{slogan}». */
  values: SummaryValues;
  actions: SectionActions;
}) {
  const [type, setType] = useState<BlockType>(types[0] ?? "richText");
  return (
    <div className="flex flex-col gap-4">
      <p className="text-label text-ink-secondary">{m.sectionsHelp}</p>
      {title ? (
        <div className="flex flex-col gap-1">
          <Label htmlFor="editor-page-title">{m.pageTitle}</Label>
          <Input
            id="editor-page-title"
            value={title.value}
            maxLength={150}
            readOnly={!canWrite}
            aria-describedby="editor-page-title-help"
            onChange={(event) => title.onChange(event.target.value)}
          />
          <p id="editor-page-title-help" className="text-label text-ink-secondary">
            {m.pageTitleHelp}
          </p>
          {title.dirty ? (
            <div>
              <Button type="button" disabled={busy} onClick={title.onApply}>
                {m.apply}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}
      {blocks.length === 0 ? <p className="text-body">{m.noSections}</p> : null}
      <ol className="flex flex-col gap-2" aria-label={m.sections}>
        {blocks.map((block, index) => {
          const name = content.blocks[block.type].name;
          const numbered = content.editor.blockTitle(index + 1, name);
          const locked = block.type === "pageContent";
          return (
            <li
              key={block.id}
              data-section={block.type}
              data-hidden={block.hidden ? "" : undefined}
              className="flex flex-col gap-1 rounded-lg border border-line-subtle p-2"
            >
              <button
                type="button"
                aria-label={m.editSection(numbered)}
                onClick={() => actions.onOpen(block.id)}
                className="flex min-h-11 min-w-0 flex-col items-start rounded-md px-2 py-1 text-left hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                <span className="flex flex-wrap items-center gap-2 text-section">
                  {numbered}
                  {block.hidden ? <Badge variant="warning">{m.hidden}</Badge> : null}
                </span>
                <span className="w-full truncate text-label text-ink-secondary">
                  {blockSummary(block.data, values) || content.blocks[block.type].description}
                </span>
              </button>
              {canWrite ? (
                <div className="flex flex-wrap items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={m.moveUp(numbered)}
                    title={m.moveUpShort}
                    disabled={busy || index === 0}
                    onClick={() => actions.onMove(block.id, -1)}
                  >
                    <ArrowUp aria-hidden="true" className="size-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={m.moveDown(numbered)}
                    title={m.moveDownShort}
                    disabled={busy || index === blocks.length - 1}
                    onClick={() => actions.onMove(block.id, 1)}
                  >
                    <ArrowDown aria-hidden="true" className="size-4" />
                  </Button>
                  {locked ? null : (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-pressed={block.hidden === true}
                        aria-label={(block.hidden ? m.showNamed : m.hideNamed)(numbered)}
                        title={block.hidden ? m.show : m.hide}
                        disabled={busy}
                        onClick={() => actions.onToggleHidden(block.id)}
                      >
                        {block.hidden ? (
                          <EyeOff aria-hidden="true" className="size-4" />
                        ) : (
                          <Eye aria-hidden="true" className="size-4" />
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={m.copyNamed(numbered)}
                        title={m.copy}
                        disabled={busy}
                        onClick={() => actions.onCopy(block.id)}
                      >
                        <Copy aria-hidden="true" className="size-4" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        aria-label={m.removeNamed(numbered)}
                        title={m.remove}
                        disabled={busy}
                        onClick={() => actions.onRemove(block.id)}
                      >
                        <Trash2 aria-hidden="true" className="size-4" />
                      </Button>
                    </>
                  )}
                </div>
              ) : null}
            </li>
          );
        })}
      </ol>
      {canWrite ? (
        <div className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-3">
          <Label htmlFor="editor-add-type">{m.addType}</Label>
          <Select
            id="editor-add-type"
            value={type}
            onChange={(event) => setType(event.target.value as BlockType)}
          >
            {types.map((one) => (
              <option key={one} value={one}>
                {content.blocks[one].name}
              </option>
            ))}
          </Select>
          <p className="text-label text-ink-secondary">{content.blocks[type].description}</p>
          <p className="text-label text-ink-secondary">{m.addAtEnd}</p>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => actions.onAdd(type)}
          >
            <Plus aria-hidden="true" className="size-4" />
            {m.add}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
