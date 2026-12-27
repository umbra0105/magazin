"use client";

import { Pause, Play } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/** Alegerea «oprește mișcarea» a vizitatorului, ținută în browser. */
const KEY = "theme-motion";
const PAUSED = "paused";

/** De la câți pixeli derulați antetul devine plin. */
const SCROLLED = 12;

function stored(): boolean {
  try {
    return window.localStorage.getItem(KEY) === PAUSED;
  } catch {
    return false;
  }
}

const apply = (paused: boolean) => {
  if (paused) document.documentElement.dataset["motion"] = PAUSED;
  else delete document.documentElement.dataset["motion"];
};

/** Oprește sau repornește toate buclele de mișcare; alegerea se păstrează între pagini și vizite. */
export function PauseButton({ pauseLabel, playLabel }: { pauseLabel: string; playLabel: string }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const saved = stored();
    setPaused(saved);
    apply(saved);
  }, []);
  const toggle = () => {
    const next = !paused;
    setPaused(next);
    apply(next);
    try {
      window.localStorage.setItem(KEY, next ? PAUSED : "");
    } catch {
      // stocarea blocată: alegerea ține cât pagina
    }
  };
  return (
    <button
      type="button"
      className="th-icon th-pause"
      aria-pressed={paused}
      aria-label={paused ? playLabel : pauseLabel}
      title={paused ? playLabel : pauseLabel}
      onClick={toggle}
    >
      {paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
    </button>
  );
}

/** Marchează antetul ca plin după derulare. */
export function HeaderState() {
  useEffect(() => {
    const header = document.querySelector<HTMLElement>("[data-theme-header]");
    if (!header) return;
    const update = () => header.toggleAttribute("data-scrolled", window.scrollY > SCROLLED);
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);
  return null;
}

const REVEAL = [
  ".sec-head",
  ".sec-facts > li",
  ".sec-card",
  ".sec-steps > li",
  ".sec-points > li",
  ".sec-gallery > li",
  ".sec-grid > li",
  ".sec-lead",
  ".sec-plan",
].join(",");

/**
 * Apariția eșalonată la derulare. Doar ce e sub marginea de jos a ecranului primește starea ascunsă, deci fără JavaScript (și
 * pentru cititoarele de ecran) totul e vizibil de la început.
 */
export function Reveal() {
  const path = usePathname();
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const below = [...document.querySelectorAll<HTMLElement>(REVEAL)].filter(
      (element) => element.getBoundingClientRect().top > window.innerHeight,
    );
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        (entry.target as HTMLElement).dataset["reveal"] = "in";
        observer.unobserve(entry.target);
      }
    });
    for (const element of below) {
      const index = element.parentElement
        ? [...element.parentElement.children].indexOf(element)
        : 0;
      element.style.setProperty("--i", String(Math.min(index, 6)));
      element.dataset["reveal"] = "pending";
      observer.observe(element);
    }
    return () => {
      observer.disconnect();
      for (const element of below) delete element.dataset["reveal"];
    };
  }, [path]);
  return null;
}
