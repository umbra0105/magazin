"use client";

import { SunMoon } from "lucide-react";
import { cn } from "@ecom/ui";
import { applyThemeChoice, readThemeChoice, writeThemeChoice } from "@/lib/theme-choice";
import { getMessages } from "@/messages";

const t = getMessages().admin.shell;

/** Trece de la deschis la închis și invers, pornind de la ce se vede acum; «Sistem» rămâne în meniul utilizatorului. */
export function toggleTheme(): void {
  const choice = readThemeChoice();
  const dark =
    choice === "dark" ||
    (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  const next = dark ? "light" : "dark";
  applyThemeChoice(next);
  writeThemeChoice(next); // fără stocare, alegerea rămâne valabilă pe pagina curentă
}

export function ThemeToggle({ className }: { className?: string }) {
  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={t.toggleTheme}
      title={t.toggleTheme}
      className={cn(
        "flex size-(--control-h) shrink-0 items-center justify-center rounded-button transition-colors duration-(--motion) hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand",
        className,
      )}
    >
      <SunMoon aria-hidden="true" className="size-5" />
    </button>
  );
}
