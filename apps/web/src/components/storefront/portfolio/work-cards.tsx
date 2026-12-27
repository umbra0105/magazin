import type { PublicWorkCard } from "@ecom/core";
import { StoreCard } from "@ecom/ui";
import Link from "@/components/store-link";
import { portfolioWorkHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";
import { WorkPhoto } from "./work-photo";

const m = getMessages().storefront.portfolio;

/** Rândul mic de deasupra titlului: tipul și localitatea, doar ce e completat. */
export const workKicker = (work: Pick<PublicWorkCard, "type" | "locality">): string =>
  [work.type?.name, work.locality].filter(Boolean).join(" · ");

/** Grila de lucrări: fotografia principală, tipul cu localitatea și titlul; tot cardul e o singură legătură. */
export function WorkCards({
  works,
  headingLevel,
}: {
  works: readonly PublicWorkCard[];
  headingLevel: 2 | 3;
}) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <ul className="grid gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
      {works.map((work) => (
        <li key={work.id} className="flex">
          <StoreCard className="relative flex w-full flex-col">
            {work.cover ? (
              <div className="aspect-4/3 overflow-hidden bg-media">
                <WorkPhoto
                  photo={work.cover}
                  sizes="(min-width: 64rem) 22rem, (min-width: 40rem) 50vw, 100vw"
                  className="h-full w-full object-cover"
                />
              </div>
            ) : null}
            <div className="flex flex-col gap-2 p-5">
              {workKicker(work) ? (
                <p className="text-sm text-ink-secondary">{workKicker(work)}</p>
              ) : null}
              <Heading className="heading-display text-subhead text-balance break-words">
                <Link
                  href={portfolioWorkHref(work.slug)}
                  className="rounded-sm after:absolute after:inset-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {work.title}
                </Link>
              </Heading>
              <span aria-hidden="true" className="text-sm underline underline-offset-4">
                {m.open}
              </span>
            </div>
          </StoreCard>
        </li>
      ))}
    </ul>
  );
}
