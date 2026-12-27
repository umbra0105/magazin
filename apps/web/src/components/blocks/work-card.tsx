import type { PublicWorkCard } from "@ecom/core";
import Link from "@/components/store-link";
import { WorkPhoto } from "@/components/storefront/portfolio/work-photo";
import { portfolioWorkHref } from "@/lib/storefront-urls";
import { getStoreMessages } from "@/messages/store";

const m = getStoreMessages().storefront.sections;
const portfolio = getStoreMessages().storefront.portfolio;

export type ShownWork = PublicWorkCard & { draft?: boolean };

/** Cardul unei lucrări dintr-o secțiune: fotografia, tipul cu localitatea și titlul. O ciornă duce la previzualizare. */
export function WorkCard({ work, headingLevel = 3 }: { work: ShownWork; headingLevel?: 2 | 3 }) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <li className="sec-work">
      <Link
        href={
          work.draft ? `/admin/previzualizare/lucrari/${work.id}` : portfolioWorkHref(work.slug)
        }
        className="sec-card-link"
      >
        {work.cover ? (
          <span className="sec-photo">
            <WorkPhoto
              photo={work.cover}
              sizes="(min-width: 64rem) 26rem, 80vw"
              className="h-full w-full object-cover"
            />
          </span>
        ) : null}
        {work.draft ? <span className="sec-draft">{m.draft}</span> : null}
        <span className="sec-meta">
          {[work.type?.name, work.locality].filter(Boolean).join(" · ")}
        </span>
        <Heading className="sec-subtitle">{work.title}</Heading>
        <span aria-hidden="true" className="sec-more">
          {portfolio.open}
        </span>
      </Link>
    </li>
  );
}
