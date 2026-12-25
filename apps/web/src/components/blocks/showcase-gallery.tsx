"use client";

import { useRef, useState, type ReactNode } from "react";

/** Rândul de fotografii care se trage cu degetul; punctele de dedesubt arată unde ești. */
export function SnapGallery({ label, items }: { label: string; items: readonly ReactNode[] }) {
  const ref = useRef<HTMLUListElement>(null);
  const [current, setCurrent] = useState(0);
  const follow = () => {
    const list = ref.current;
    const first = list?.firstElementChild as HTMLElement | null;
    if (!list || !first) return;
    const atEnd = list.scrollLeft + list.clientWidth >= list.scrollWidth - 4;
    const step = first.offsetWidth + parseFloat(getComputedStyle(list).columnGap || "0");
    setCurrent(atEnd ? items.length - 1 : Math.round(list.scrollLeft / step));
  };
  return (
    <div className="flex flex-col gap-4">
      {/* lista se poate derula și din tastatură */}
      <ul ref={ref} className="showcase-gallery" tabIndex={0} aria-label={label} onScroll={follow}>
        {items.map((item, index) => (
          <li key={index}>{item}</li>
        ))}
      </ul>
      {items.length > 1 ? (
        <div aria-hidden="true" className="showcase-dots">
          {items.map((_, index) => (
            <i key={index} {...(index === current ? { "data-active": true } : {})} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
