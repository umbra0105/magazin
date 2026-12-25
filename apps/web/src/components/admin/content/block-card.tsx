"use client";

import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import type { BlockType } from "@ecom/core";
import { Button } from "@ecom/ui";
import { blockSummary } from "@/lib/block-summary";
import { getMessages } from "@/messages";

const m = getMessages().admin.content;
const e = m.editor;

export interface BlockCardProps {
  id: string;
  type: BlockType;
  data: Record<string, unknown>;
  index: number;
  total: number;
  expanded: boolean;
  /** Secțiunea nu se vede în magazin (rămâne în pagină). */
  hidden: boolean;
  canWrite: boolean;
  onToggle: () => void;
  onVisibility: () => void;
  onMove: (delta: number) => void;
  onDuplicate: () => void;
  onSavePreset: () => void;
  onRemove: () => void;
  /** Câmpurile blocului: rămân montate și când cardul e restrâns (editorul de text își păstrează starea). */
  children: ReactNode;
}

/** Cardul unui bloc din editor (docs/17 §4, 6c). */
export function BlockCard(props: BlockCardProps) {
  const { id, type, data, index, total, expanded, canWrite, children } = props;
  const name = m.blocks[type].name;
  const numbered = e.blockTitle(index + 1, name);
  const about = expanded ? m.blocks[type].description : blockSummary(data) || e.noSummary;
  const bodyId = `block-body-${id}`;
  const Chevron = expanded ? ChevronDown : ChevronRight;
  return (
    <li
      data-block={type}
      data-expanded={expanded}
      data-hidden={props.hidden}
      className="relative flex flex-col gap-4 rounded-lg border border-line-subtle p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex w-full min-w-0 items-start gap-1 pr-12 sm:w-auto sm:flex-1 sm:basis-48 sm:pr-0">
          {/* fără drept de scriere formularul e dezactivat, deci cardurile rămân extinse, fără buton mort */}
          {canWrite ? (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-expanded={expanded}
              aria-controls={bodyId}
              aria-label={e.toggleBlock(numbered)}
              onClick={props.onToggle}
            >
              <Chevron aria-hidden="true" className="size-4" />
            </Button>
          ) : null}
          <div className="flex min-w-0 flex-col">
            <h3 className="text-section">
              {numbered}
              {props.hidden ? (
                <span className="ml-2 text-label text-ink-secondary">{e.hiddenBadge}</span>
              ) : null}
            </h3>
            <p data-block-summary title={about} className="truncate text-label text-ink-secondary">
              {about}
            </p>
          </div>
        </div>
        {canWrite ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              aria-label={e.moveUp(`${index + 1}. ${name}`)}
              disabled={index === 0}
              onClick={() => props.onMove(-1)}
            >
              <ArrowUp aria-hidden="true" className="size-4" />
              {e.moveUpShort}
            </Button>
            <Button
              type="button"
              variant="outline"
              aria-label={e.moveDown(`${index + 1}. ${name}`)}
              disabled={index === total - 1}
              onClick={() => props.onMove(1)}
            >
              <ArrowDown aria-hidden="true" className="size-4" />
              {e.moveDownShort}
            </Button>
            <Button
              type="button"
              variant="ghost"
              aria-pressed={props.hidden}
              aria-label={(props.hidden ? e.show : e.hide)(`${index + 1}. ${name}`)}
              onClick={props.onVisibility}
            >
              {props.hidden ? e.showShort : e.hideShort}
            </Button>
            <Button
              type="button"
              variant="ghost"
              aria-label={e.duplicate(`${index + 1}. ${name}`)}
              onClick={props.onDuplicate}
            >
              {e.duplicateShort}
            </Button>
            <Button
              type="button"
              variant="ghost"
              aria-label={e.savePreset(`${index + 1}. ${name}`)}
              onClick={props.onSavePreset}
            >
              {e.savePresetShort}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-2 top-2 sm:static"
              aria-label={e.remove(`${index + 1}. ${name}`)}
              title={e.removeConfirm}
              onClick={props.onRemove}
            >
              <Trash2 aria-hidden="true" className="size-4" />
            </Button>
          </div>
        ) : null}
      </div>
      <div id={bodyId} hidden={!expanded} className={expanded ? "flex flex-col gap-4" : undefined}>
        {children}
      </div>
    </li>
  );
}
