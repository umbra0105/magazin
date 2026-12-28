"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, type ReactNode } from "react";

/** Rând care se derulează cu degetul sau cu butoanele; nu pornește singur. */
export function Carousel({
  previousLabel,
  nextLabel,
  children,
}: {
  previousLabel: string;
  nextLabel: string;
  children: ReactNode;
}) {
  const track = useRef<HTMLUListElement>(null);
  const move = (direction: -1 | 1) => {
    const list = track.current;
    const card = list?.firstElementChild;
    if (!list || !card) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    list.scrollBy({
      left: direction * card.getBoundingClientRect().width,
      behavior: still ? "auto" : "smooth",
    });
  };
  return (
    <div className="sec-carousel">
      <ul ref={track} className="sec-track">
        {children}
      </ul>
      <div className="sec-carousel-buttons">
        <button type="button" aria-label={previousLabel} onClick={() => move(-1)}>
          <ChevronLeft aria-hidden="true" />
        </button>
        <button type="button" aria-label={nextLabel} onClick={() => move(1)}>
          <ChevronRight aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
