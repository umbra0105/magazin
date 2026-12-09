import { Rating, storeButtonVariants } from "@ecom/ui";
import { REVIEW_INFO_DEFAULT_RO } from "@/messages/reviews-ro";
import type { ProductReviewsData } from "@/lib/review-ratings";
import { formatTenths, sharePercent } from "@/lib/review-format";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";
import { ReviewsList } from "./reviews-list";

const m = getMessages().reviews.product;

/** Linia «4,5 · 12 recenzii» de lângă titlul produsului (legătură spre secțiunea de recenzii); nimic fără recenzii aprobate. */
export function ProductRatingLink({ data, locale }: { data: ProductReviewsData; locale: string }) {
  const { summary } = data;
  if (summary.count === 0 || summary.averageTenths === null) return null;
  const average = formatTenths(summary.averageTenths, locale);
  return (
    <a
      href="#recenzii"
      data-rating-link
      className="flex w-fit items-center gap-2 rounded text-sm text-ink-secondary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
    >
      <Rating
        tenths={summary.averageTenths}
        label={getMessages().reviews.ratingLabel(average, summary.count)}
        size="sm"
      >
        <span className="tabular-nums">
          {average} · {getMessages().reviews.countText(summary.count)}
        </span>
      </Rating>
    </a>
  );
}

/**
 * Secțiunea «Recenzii clienți» de pe pagina produsului (Faza 17b): rezumat (media cu o zecimală, numărul, histograma pe stele),
 * invitația de a scrie, lista recenziilor APROBATE și textul de informare, mereu vizibil sub listă. Se randează doar cu funcția
 * `reviews` pornită (apelantul nu o cheamă altfel). Fără recenzii aprobate: o invitație scurtă, nu un bloc gol.
 */
export async function ProductReviews({
  data,
  product,
  storeName,
  locale,
}: {
  data: ProductReviewsData;
  product: { id: string; slug: string };
  storeName: string;
  locale: string;
}) {
  const { summary, view } = data;
  const info = (await getSettings().getGroup("reviews")).infoText.trim() || REVIEW_INFO_DEFAULT_RO;
  const writeHref = `/cont/recenzii/nou?produs=${encodeURIComponent(product.slug)}`;
  const average =
    summary.averageTenths === null ? null : formatTenths(summary.averageTenths, locale);

  return (
    <section
      id="recenzii"
      aria-labelledby="recenzii-titlu"
      className="flex scroll-mt-24 flex-col gap-6"
      data-product-reviews
    >
      <h2 id="recenzii-titlu" className="heading-display text-2xl">
        {m.title}
      </h2>
      <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:gap-12">
        <div className="flex flex-col gap-4 lg:w-80 lg:shrink-0" aria-label={m.summaryLabel}>
          {summary.count > 0 && summary.averageTenths !== null && average !== null ? (
            <>
              <div className="flex flex-col gap-1">
                <p className="text-5xl font-semibold tabular-nums" data-review-average>
                  {average}
                </p>
                <Rating
                  tenths={summary.averageTenths}
                  label={getMessages().reviews.ratingLabel(average, summary.count)}
                  size="lg"
                >
                  <span className="text-sm text-ink-secondary" data-review-count>
                    {getMessages().reviews.countText(summary.count)}
                  </span>
                </Rating>
              </div>
              <ul aria-label={m.histogramLabel} className="flex flex-col gap-1.5">
                {([5, 4, 3, 2, 1] as const).map((stars) => (
                  <li
                    key={stars}
                    className="flex items-center gap-2 text-sm"
                    aria-label={m.starsRow(stars, summary.distribution[stars])}
                  >
                    <span aria-hidden="true" className="w-4 shrink-0 text-right tabular-nums">
                      {stars}
                    </span>
                    <span
                      aria-hidden="true"
                      className="h-2 flex-1 overflow-hidden rounded-full bg-line-subtle"
                    >
                      <span
                        className="block h-full rounded-full bg-brand"
                        style={{
                          width: `${sharePercent(summary.distribution[stars], summary.count)}%`,
                        }}
                      />
                    </span>
                    <span
                      aria-hidden="true"
                      className="w-8 shrink-0 tabular-nums text-ink-secondary"
                    >
                      {summary.distribution[stars]}
                    </span>
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <a
            href={writeHref}
            className={storeButtonVariants({ variant: "secondary" })}
            data-write-review
          >
            {m.write}
          </a>
        </div>
        <div className="min-w-0 flex-1">
          {view.items.length === 0 ? (
            <p className="text-ink-secondary" data-reviews-empty>
              {m.empty}
            </p>
          ) : (
            <ReviewsList productId={product.id} initial={view} storeName={storeName} />
          )}
        </div>
      </div>
      <aside className="max-w-prose rounded-card bg-card p-4 text-sm" data-review-info>
        <h3 className="font-semibold">{m.infoTitle}</h3>
        <p className="mt-1 text-ink-secondary">{info}</p>
      </aside>
    </section>
  );
}
