"use client";

import { Pause, Play } from "lucide-react";
import { useEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { getStoreMessages } from "@/messages/store";
import { useReducedMotion } from "./use-reduced-motion";

const m = getStoreMessages().showcase;

/** Cât stă o fotografie și de la câți pixeli o mișcare a degetului schimbă fotografia. */
const SLIDE_MS = 6000;
const SWIPE_PX = 50;

/**
 * Prima secțiune: fotografiile (randate pe server) se schimbă singure și cu degetul. Prima e vizibilă și fără JavaScript;
 * cu «reducere mișcare» nu se schimbă singure. Butonul de oprire e cerut de accesibilitate (conținut care se mișcă singur).
 */
export function Slideshow({
  count,
  id,
  className,
  children,
}: {
  count: number;
  id?: string | undefined;
  className: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const start = useRef<number | null>(null);
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(true);
  const reduced = useReducedMotion();

  useEffect(() => {
    ref.current
      ?.querySelectorAll("[data-slide]")
      .forEach((slide, index) => slide.toggleAttribute("data-active", index === active));
  }, [active]);

  useEffect(() => {
    if (!playing || reduced || count < 2) return;
    const timer = window.setTimeout(() => setActive((active + 1) % count), SLIDE_MS);
    return () => window.clearTimeout(timer);
  }, [active, count, playing, reduced]);

  const release = (event: PointerEvent) => {
    const from = start.current;
    start.current = null;
    if (from === null || count < 2 || Math.abs(event.clientX - from) < SWIPE_PX) return;
    setActive((active + (event.clientX < from ? 1 : count - 1)) % count);
  };

  return (
    <section
      ref={ref}
      id={id}
      data-showcase
      data-showcase-hero
      data-block="slideshowHero"
      {...(count === 0 ? { "data-empty": true } : {})}
      className={className}
      onPointerDown={(event) => {
        start.current = event.clientX;
      }}
      onPointerUp={release}
    >
      {children}
      {count > 1 && !reduced ? (
        <button
          type="button"
          className="showcase-pause"
          aria-label={playing ? m.pause : m.play}
          onClick={() => setPlaying(!playing)}
        >
          {playing ? (
            <Pause aria-hidden="true" className="size-4" />
          ) : (
            <Play aria-hidden="true" className="size-4" />
          )}
        </button>
      ) : null}
    </section>
  );
}
