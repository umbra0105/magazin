import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export interface MediaTextProps {
  title: string;
  text?: string | undefined;
  media?: ReactNode;
  /** De la `lg` în sus; pe telefon imaginea stă mereu deasupra textului. */
  imagePosition?: "left" | "right";
  actions?: ReactNode;
  className?: string;
}

/**
 * Text cu imagine (Faza 16a): două coloane egale, imaginea întreagă (fără tăiere) pe masa foto din token. Textul își
 * păstrează rândurile scrise în admin.
 */
export function MediaText({
  title,
  text,
  media,
  imagePosition = "left",
  actions,
  className,
}: MediaTextProps) {
  return (
    <section className={cn("grid items-center gap-8 lg:grid-cols-2 lg:gap-14", className)}>
      {media ? (
        <div
          className={cn(
            "overflow-hidden rounded-card bg-media [&_img]:h-auto [&_img]:w-full",
            imagePosition === "right" ? "lg:order-2" : "",
          )}
        >
          {media}
        </div>
      ) : null}
      <div className={cn("flex flex-col items-start gap-4", media ? "" : "lg:col-span-2")}>
        <h2 className="heading-display text-headline text-balance">{title}</h2>
        {text ? (
          <p className="max-w-xl whitespace-pre-line text-lede text-ink-secondary">{text}</p>
        ) : null}
        {actions ? <div className="flex flex-wrap gap-3">{actions}</div> : null}
      </div>
    </section>
  );
}
