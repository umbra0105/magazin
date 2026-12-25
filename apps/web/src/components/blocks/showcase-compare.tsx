"use client";

import { MoveHorizontal } from "lucide-react";
import { useState, type CSSProperties, type ReactNode } from "react";
import { getStoreMessages } from "@/messages/store";

const m = getStoreMessages().showcase;

/** Cele două fotografii, una peste alta, cu un cursor (și din tastatură: e un câmp de interval). */
export function CompareSlider({
  before,
  after,
  beforeLabel,
  afterLabel,
}: {
  before: ReactNode;
  after: ReactNode;
  beforeLabel: string;
  afterLabel: string;
}) {
  const [position, setPosition] = useState(50);
  return (
    <div className="showcase-compare" style={{ "--split": `${position}%` } as CSSProperties}>
      {after}
      <div className="showcase-before">{before}</div>
      <span className="showcase-tag left-3">{beforeLabel}</span>
      <span className="showcase-tag right-3">{afterLabel}</span>
      <span aria-hidden="true" className="showcase-split-line" />
      <input
        type="range"
        min={0}
        max={100}
        value={position}
        aria-label={m.compare}
        onChange={(event) => setPosition(Number(event.target.value))}
      />
      <span aria-hidden="true" className="showcase-knob">
        <MoveHorizontal className="size-5" />
      </span>
    </div>
  );
}
