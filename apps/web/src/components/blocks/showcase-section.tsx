import { Container, cn } from "@ecom/ui";
import type { ReactNode } from "react";

/** O secțiune de prezentare pe toată lățimea: ancora din adresă, fundalul și titlul centrat. */
export function ShowcaseSection({
  anchor,
  tone = "page",
  className,
  children,
}: {
  anchor?: string | undefined;
  tone?: "page" | "muted" | "night";
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={anchor}
      data-showcase
      className={cn(
        "showcase-section py-14 sm:py-16",
        tone === "muted" && "bg-card",
        tone === "night" && "showcase-night",
      )}
    >
      <Container className={cn("showcase-reveal flex flex-col gap-8", className)}>
        {children}
      </Container>
    </section>
  );
}

export function ShowcaseTitle({ title, lede }: { title: string; lede?: string | undefined }) {
  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-3 text-center">
      <h2 className="heading-display text-headline text-balance">{title}</h2>
      {lede ? <p className="text-lede text-ink-secondary">{lede}</p> : null}
    </div>
  );
}
