import type { ReactNode } from "react";
import { Breadcrumbs, type Crumb } from "@/components/storefront/catalog/breadcrumbs";

/** Capul cu fotografie al paginilor magazinului (categorie, lucrare): același marcaj ca deschiderea unei pagini. */
export function StonePageHero({
  photo,
  trail,
  title,
  kicker,
  height = "medium",
}: {
  photo: ReactNode | null;
  trail: Crumb[];
  title: string;
  kicker?: string | undefined;
  /** categoriile au un cap mai scund, ca produsele să se vadă din primul ecran */
  height?: "medium" | "low" | undefined;
}) {
  return (
    <section
      className="th-hero"
      data-hero
      data-first=""
      data-height={photo ? height : "low"}
      {...(!photo && { "data-plain": "" })}
    >
      {photo ? <span className="th-hero-photo">{photo}</span> : null}
      <span aria-hidden="true" className="fx" data-fx="water" />
      <div className="th-hero-inner">
        <Breadcrumbs items={trail} current={title} />
        {kicker ? <p className="sec-kicker">{kicker}</p> : null}
        <h1 className="th-hero-title">{title}</h1>
      </div>
    </section>
  );
}
