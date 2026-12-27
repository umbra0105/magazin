import type { PublicWork, PublicWorkCard, StorefrontTheme } from "@ecom/core";
import type { ReactNode } from "react";
import type { StorefrontChrome } from "@/lib/storefront-chrome";
import { StoneFooter } from "./stone-water/footer";
import { StoneHeader } from "./stone-water/header";
import { Reveal } from "./stone-water/motion";
import { StonePageHero } from "./stone-water/page-hero";
import { StoneWorkPage } from "./stone-water/work-page";
import type { Crumb } from "@/components/storefront/catalog/breadcrumbs";

interface ThemeFrame {
  header: (chrome: StorefrontChrome) => ReactNode;
  footer: (chrome: StorefrontChrome, year: number) => ReactNode;
  /** Comportamente fără conținut propriu. */
  extras: () => ReactNode;
  /** Capul cu fotografie al unei pagini a magazinului (categorie). */
  pageHero: (props: { photo: ReactNode; trail: Crumb[]; title: string }) => ReactNode;
  /** Pagina unei lucrări. */
  workPage: (work: PublicWork, others: readonly PublicWorkCard[]) => ReactNode;
}

/** Ce arată altfel fiecare temă de aspect; tema implicită folosește paginile obișnuite ale vitrinei. */
export const THEME_FRAMES: Readonly<Partial<Record<StorefrontTheme, ThemeFrame>>> = {
  "stone-water": {
    header: (chrome) => <StoneHeader chrome={chrome} />,
    footer: (chrome, year) => <StoneFooter chrome={chrome} year={year} />,
    extras: () => <Reveal />,
    pageHero: (props) => <StonePageHero {...props} height="low" />,
    workPage: (work, others) => <StoneWorkPage work={work} others={others} />,
  },
};
