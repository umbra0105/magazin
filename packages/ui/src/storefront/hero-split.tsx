import type { ReactNode } from "react";
import { cn } from "../lib/cn";
import { Container } from "./container";

export interface HeroSplitProps {
  title: string;
  /** Text mic deasupra titlului; nu face parte din titlu. */
  kicker?: string | undefined;
  lede?: string | undefined;
  /** Acțiunile (legături reale, nu butoane moarte); de obicei una principală. */
  actions?: ReactNode;
  /** Coloana din dreapta: de obicei un produs pe masa foto (`HeroProduct`). Pe telefon trece sub text. */
  aside?: ReactNode;
  /** `h1` pe pagina pe care hero-ul îi dă titlul; `h2` când pagina are deja un `h1`. */
  titleAs?: "h1" | "h2";
  className?: string;
}

/**
 * Hero-ul fără fotografie de magazin (docs/21 §2.3, direcția «echilibrat»): pe fundalul paginii, în două coloane. Textul, aliniat la
 * stânga, are titlul mare din preset, o singură frază și acțiunea; în dreapta, un produs real pe masa foto din token. Nu are strat
 * întunecat și nicio animație de intrare. Fără `aside` textul ocupă toată lățimea. `data-hero` rămâne, ca header-ul «sticlă» să
 * știe că pagina începe cu un hero (acolo se așază sub el).
 */
export function HeroSplit({
  title,
  kicker,
  lede,
  actions,
  aside,
  titleAs: Title = "h1",
  className,
}: HeroSplitProps) {
  return (
    <section data-hero className={cn("py-section", className)}>
      <Container className="grid items-center gap-10 lg:grid-cols-12 lg:gap-14">
        <div className={cn("flex flex-col", aside ? "lg:col-span-6" : "lg:col-span-12")}>
          {kicker ? <p className="mb-4 text-sm text-ink-secondary">{kicker}</p> : null}
          <Title className="heading-display text-hero text-balance">{title}</Title>
          {lede ? <p className="mt-6 max-w-xl text-lede text-ink-secondary">{lede}</p> : null}
          {actions ? <div className="mt-8 flex flex-wrap gap-3">{actions}</div> : null}
        </div>
        {aside ? <div className="lg:col-span-6">{aside}</div> : null}
      </Container>
    </section>
  );
}
