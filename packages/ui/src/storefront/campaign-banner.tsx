import type { ReactNode } from "react";
import { cn } from "../lib/cn";

export interface CampaignBannerProps {
  title: string;
  text?: string | undefined;
  /** Imaginea (deja o `<img>` cu dimensiuni explicite); lipsă = doar textul. */
  media?: ReactNode;
  /** Legătura-buton a campaniei. */
  actions?: ReactNode;
  headingLevel?: 2 | 3;
  className?: string;
}

/**
 * Banner de campanie (Faza 16a): un card lat cu textul în stânga și imaginea în dreapta (pe telefon imaginea trece
 * deasupra). Titlul e un `h2` (pagina are un singur `h1`); culorile vin din tokenii temei, fără strat peste imagine, deci
 * textul rămâne lizibil cu orice fotografie. Fără programare: bannerele programabile vin în 16c.
 */
export function CampaignBanner({
  title,
  text,
  media,
  actions,
  headingLevel = 2,
  className,
}: CampaignBannerProps) {
  const Title = headingLevel === 2 ? "h2" : "h3";
  return (
    <section className={cn("grid overflow-hidden rounded-card bg-card lg:grid-cols-2", className)}>
      {media ? (
        <div className="aspect-video bg-media lg:order-2 lg:aspect-auto lg:min-h-72 [&_img]:size-full [&_img]:object-cover">
          {media}
        </div>
      ) : null}
      <div
        className={cn(
          "flex flex-col items-start justify-center gap-4 p-6 sm:p-10",
          media ? "" : "lg:col-span-2",
        )}
      >
        <Title className="heading-display text-headline text-balance">{title}</Title>
        {text ? <p className="max-w-xl text-lede text-ink-secondary">{text}</p> : null}
        {actions ? <div className="flex flex-wrap gap-3">{actions}</div> : null}
      </div>
    </section>
  );
}
