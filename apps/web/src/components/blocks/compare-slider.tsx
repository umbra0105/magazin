"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

const START = 50;
/** Drumul făcut o singură dată, singur, ca vizitatorul să vadă că se poate trage. */
const SWEEP = [50, 68, 34, 50];
const SWEEP_MS = 2400;

/**
 * Două fotografii suprapuse, comparate cu un cursor. Se mișcă singur o singură dată, când ajunge pe ecran, doar dacă
 * mișcarea nu e oprită; la prima atingere rămâne la vizitator.
 */
export function CompareSlider({
  before,
  after,
  beforeLabel,
  afterLabel,
  sliderLabel,
}: {
  before: ReactNode;
  after: ReactNode;
  beforeLabel: ReactNode;
  afterLabel: ReactNode;
  sliderLabel: string;
}) {
  const [position, setPosition] = useState(START);
  const box = useRef<HTMLDivElement>(null);
  const touched = useRef(false);

  useEffect(() => {
    const element = box.current;
    if (!element || typeof IntersectionObserver === "undefined") return;
    let frame = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        observer.disconnect();
        const still =
          window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
          document.documentElement.dataset["motion"] === "paused";
        if (still || touched.current) return;
        const started = performance.now();
        const step = (now: number) => {
          if (touched.current) return;
          const t = Math.min(1, (now - started) / SWEEP_MS) * (SWEEP.length - 1);
          const i = Math.min(SWEEP.length - 2, Math.floor(t));
          const from = SWEEP[i] ?? START;
          const to = SWEEP[i + 1] ?? START;
          setPosition(from + (to - from) * (t - i));
          if (t < SWEEP.length - 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
      },
      { threshold: 0.6 },
    );
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div ref={box} className="sec-compare" style={{ "--pos": `${position}%` } as CSSProperties}>
      <div className="sec-compare-after">{after}</div>
      <div className="sec-compare-before">{before}</div>
      {beforeLabel ? <span className="sec-compare-label">{beforeLabel}</span> : null}
      {afterLabel ? (
        <span className="sec-compare-label sec-compare-label-end">{afterLabel}</span>
      ) : null}
      <span aria-hidden="true" className="sec-compare-line" />
      <input
        type="range"
        min={0}
        max={100}
        value={Math.round(position)}
        aria-label={sliderLabel}
        onChange={(event) => {
          touched.current = true;
          setPosition(Number(event.target.value));
        }}
      />
    </div>
  );
}
