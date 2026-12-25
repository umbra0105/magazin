"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** Unde, pe înălțimea ecranului, «ajunge» linia cât derulezi. */
const REACH = 0.68;

/**
 * Linia dintre etape: se trasează printre desene și se desenează pe măsură ce cobori. Cu «reducere mișcare» e întreagă de
 * la început. Fără JavaScript lipsește, iar etapele rămân complete.
 */
export function ProcessLine({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = ref.current;
    const base = root?.querySelector<SVGPathElement>("[data-line-base]");
    const drawn = root?.querySelector<SVGPathElement>("[data-line-drawn]");
    const dot = root?.querySelector<SVGCircleElement>("[data-line-dot]");
    if (!root || !base || !drawn || !dot) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)");
    let length = 0;

    const draw = () => {
      if (length === 0) return;
      const box = root.getBoundingClientRect();
      const reached = window.innerHeight * REACH - box.top - 100;
      const share = still.matches
        ? 1
        : Math.min(1, Math.max(0, reached / Math.max(1, box.height - 160)));
      drawn.style.strokeDashoffset = String(length * (1 - share));
      const point = drawn.getPointAtLength(length * share);
      dot.setAttribute("cx", String(point.x));
      dot.setAttribute("cy", String(point.y));
      root.querySelectorAll("li").forEach((step) => {
        step.toggleAttribute(
          "data-on",
          still.matches || step.getBoundingClientRect().top < window.innerHeight * REACH,
        );
      });
    };

    const trace = () => {
      const box = root.getBoundingClientRect();
      const art = Array.from(root.querySelectorAll<HTMLElement>("[data-art]"), (element) => {
        const rect = element.getBoundingClientRect();
        return {
          x: rect.left - box.left + rect.width / 2,
          top: rect.top - box.top,
          bottom: rect.bottom - box.top,
        };
      });
      let path = "";
      for (let index = 0; index < art.length - 1; index += 1) {
        const from = art[index]!;
        const to = art[index + 1]!;
        const middle = (from.bottom + to.top) / 2;
        path += `${index === 0 ? "M" : " L"}${from.x} ${from.bottom} C${from.x} ${middle + 50} ${to.x} ${middle - 50} ${to.x} ${to.top}`;
      }
      base.setAttribute("d", path);
      drawn.setAttribute("d", path);
      length = path ? drawn.getTotalLength() : 0;
      drawn.style.strokeDasharray = String(length);
      draw();
    };

    const resize = new ResizeObserver(trace);
    resize.observe(root);
    window.addEventListener("scroll", draw, { passive: true });
    still.addEventListener("change", draw);
    return () => {
      resize.disconnect();
      window.removeEventListener("scroll", draw);
      still.removeEventListener("change", draw);
    };
  }, []);

  return (
    <div ref={ref} className="showcase-flow">
      <svg aria-hidden="true" className="showcase-path">
        <path data-line-base />
        <path data-line-drawn />
        <circle data-line-dot r="6" cx="-20" cy="-20" />
      </svg>
      {children}
    </div>
  );
}
