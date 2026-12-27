import type { StorefrontTheme } from "@ecom/core";
import Link from "@/components/store-link";
import { WorkCard, type ShownWork } from "@/components/blocks/work-card";
import { PORTFOLIO_PATH, portfolioTypeHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";
import { WorkCards } from "./work-cards";

const m = getMessages().storefront.portfolio;

const CHIP =
  "inline-flex h-11 items-center rounded-full px-5 text-sm font-medium transition-colors duration-(--motion) focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand";
const IDLE = `${CHIP} bg-card text-ink hover:bg-card-hover`;
const CURRENT = `${CHIP} bg-action text-action-fg`;

/**
 * Filtrul pe tipuri și lista lucrărilor: aceeași pe «/lucrari», în pagina așezată acolo și în previzualizarea ei. Temele de
 * aspect arată cardurile ca în secțiunile de pagină.
 */
export function WorkListing({
  types,
  current,
  works,
  theme,
}: {
  types: readonly { slug: string; name: string }[];
  current: string;
  works: readonly ShownWork[];
  theme: StorefrontTheme;
}) {
  return (
    <>
      {types.length > 0 ? (
        <nav aria-label={m.filterLabel} className="flex flex-wrap gap-2" data-work-filter>
          <Link
            href={PORTFOLIO_PATH}
            className={current === "" ? CURRENT : IDLE}
            {...(current === "" && { "aria-current": "page" as const })}
          >
            {m.all}
          </Link>
          {types.map((type) => (
            <Link
              key={type.slug}
              href={portfolioTypeHref(type.slug)}
              className={current === type.slug ? CURRENT : IDLE}
              {...(current === type.slug && { "aria-current": "page" as const })}
            >
              {type.name}
            </Link>
          ))}
        </nav>
      ) : null}
      {works.length === 0 ? (
        <p className="text-lede text-ink-secondary">{m.empty}</p>
      ) : theme === "default" ? (
        <WorkCards works={works} headingLevel={2} />
      ) : (
        <ul className="sec-grid">
          {works.map((work) => (
            <WorkCard key={work.id} work={work} headingLevel={2} />
          ))}
        </ul>
      )}
    </>
  );
}
