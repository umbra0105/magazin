"use client";

import { ChevronLeft, ChevronRight, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { getStoreMessages } from "@/messages/store";
import { useReducedMotion } from "./use-reduced-motion";

const m = getStoreMessages().showcase;

const TURN_MS = 3200;
const SWIPE_PX = 50;
/** Raza cercului, în procente din latura pătratului. */
const RADIUS = 41;

export interface RingItem {
  title: string;
  icon: ReactNode;
  image: ReactNode;
  body: ReactNode;
}

/** Poziția pe cerc a serviciului `index`, pornind de sus, în sensul acelor de ceasornic. */
const place = (index: number, count: number) => {
  const angle = ((index * 360) / count - 90) * (Math.PI / 180);
  return {
    left: `${(50 + RADIUS * Math.cos(angle)).toFixed(2)}%`,
    top: `${(50 + RADIUS * Math.sin(angle)).toFixed(2)}%`,
  };
};

/**
 * Serviciile așezate în cerc. Se schimbă singure cât sunt pe ecran, până când vizitatorul alege el (atingere, săgeți sau
 * glisare). Toate textele sunt în HTML; fără JavaScript se arată ca listă.
 */
export function ServiceRing({ items }: { items: readonly RingItem[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const start = useRef<number | null>(null);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [seen, setSeen] = useState(false);
  const reduced = useReducedMotion();
  const count = items.length;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver((entries) => {
      setSeen(entries.some((entry) => entry.isIntersecting));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || !seen || reduced) return;
    const timer = window.setTimeout(() => setActive((active + 1) % count), TURN_MS);
    return () => window.clearTimeout(timer);
  }, [active, count, playing, seen, reduced]);

  const pick = (index: number) => {
    setPlaying(false);
    setActive((index + count) % count);
  };
  const release = (event: PointerEvent) => {
    const from = start.current;
    start.current = null;
    if (from !== null && Math.abs(event.clientX - from) >= SWIPE_PX) {
      pick(active + (event.clientX < from ? 1 : -1));
    }
  };
  const progress = active === 0 ? 0.1 : (active / (count - 1)) * 100;

  return (
    <div
      ref={ref}
      className="showcase-ring"
      onPointerDown={(event) => {
        start.current = event.clientX;
      }}
      onPointerUp={release}
    >
      <div className="showcase-orbit">
        <svg viewBox="0 0 100 100" aria-hidden="true" className="showcase-orbit-line">
          <circle cx="50" cy="50" r={RADIUS} />
          <circle
            cx="50"
            cy="50"
            r={RADIUS}
            pathLength="100"
            strokeDasharray={`${progress} 100`}
            data-progress
          />
        </svg>
        <div className="showcase-core">
          {items.map((item, index) => (
            <div key={index} data-core {...(index === active ? { "data-active": true } : {})}>
              {item.image}
            </div>
          ))}
        </div>
        {items.map((item, index) => (
          <button
            key={index}
            type="button"
            className="showcase-node"
            style={place(index, count)}
            aria-label={item.title}
            aria-pressed={index === active}
            onClick={() => pick(index)}
          >
            {item.icon}
          </button>
        ))}
      </div>
      <div className="showcase-detail">
        <button
          type="button"
          className="showcase-arrow"
          aria-label={m.previous}
          onClick={() => pick(active - 1)}
        >
          <ChevronLeft aria-hidden="true" className="size-5" />
        </button>
        <div className="min-w-0 text-center">
          {items.map((item, index) => (
            <article
              key={index}
              className="showcase-service"
              {...(index === active ? { "data-active": true } : {})}
            >
              {item.body}
            </article>
          ))}
        </div>
        <button
          type="button"
          className="showcase-arrow"
          aria-label={m.next}
          onClick={() => pick(active + 1)}
        >
          <ChevronRight aria-hidden="true" className="size-5" />
        </button>
      </div>
      {reduced ? null : (
        <button
          type="button"
          className="showcase-arrow showcase-ring-pause"
          aria-label={playing ? m.pause : m.play}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? (
            <Pause aria-hidden="true" className="size-4" />
          ) : (
            <Play aria-hidden="true" className="size-4" />
          )}
        </button>
      )}
    </div>
  );
}
