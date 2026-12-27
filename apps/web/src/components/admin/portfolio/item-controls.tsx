"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { Button } from "@ecom/ui";
import { getMessages } from "@/messages";

const m = getMessages().admin.portfolio.editor;

/** Butoanele unui element de listă: sus, jos, scoate. `what` spune cititorului de ecran despre ce element e vorba. */
export function ItemControls({
  what,
  index,
  count,
  onMove,
  onRemove,
}: {
  what: string;
  index: number;
  count: number;
  onMove: (step: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex shrink-0 justify-end gap-1" data-item-controls>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={index === 0}
        aria-label={m.moveUp(what)}
        title={m.moveUpShort}
        onClick={() => onMove(-1)}
      >
        <ArrowUp aria-hidden="true" className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        disabled={index === count - 1}
        aria-label={m.moveDown(what)}
        title={m.moveDownShort}
        onClick={() => onMove(1)}
      >
        <ArrowDown aria-hidden="true" className="size-4" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={m.remove(what)}
        title={m.removeShort}
        onClick={onRemove}
      >
        <Trash2 aria-hidden="true" className="size-4" />
      </Button>
    </div>
  );
}
