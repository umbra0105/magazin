"use client";

import { useRef, useState, useTransition } from "react";
import { Rating, StoreButton, StorePill, cn } from "@ecom/ui";
import { REVIEW_SORTS, type ReviewSort } from "@ecom/shared/review-constants";
import { loadProductReviews } from "@/app/(storefront)/produs/[slug]/recenzii-actions";
import type { PublicReviewsView } from "@/lib/review-ratings";
import { getStoreMessages } from "@/messages/store";

const m = getStoreMessages().reviews.product;
const verifiedText = getStoreMessages().reviews.verified;

/** O recenzie publică, randată ca TEXT (React îl escapează; nicăieri HTML interpretat), cu rândurile noi păstrate. */
function ReviewItem({
  review,
  storeName,
}: {
  review: PublicReviewsView["items"][number];
  storeName: string;
}) {
  return (
    <li
      className="flex flex-col gap-2 border-t border-line-subtle pt-5 first:border-t-0 first:pt-0"
      data-review
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Rating tenths={review.rating * 10} label={m.starsOf(review.rating)} size="sm" />
        {review.isVerified ? (
          <StorePill tone="success" data-review-verified>
            {verifiedText}
          </StorePill>
        ) : null}
      </div>
      {review.title ? <h3 className="break-words text-lg font-semibold">{review.title}</h3> : null}
      <p className="max-w-prose whitespace-pre-wrap break-words" data-review-body>
        {review.body}
      </p>
      <p className="text-sm text-ink-secondary">
        <span data-review-author>{review.displayName}</span> · {m.published(review.dateText)}
      </p>
      {review.reply ? (
        <div className="mt-1 max-w-prose rounded-card bg-card p-4" data-review-reply>
          <p className="text-sm font-semibold">{m.reply(storeName)}</p>
          <p className="mt-1 whitespace-pre-wrap break-words">{review.reply.text}</p>
          <p className="mt-1 text-sm text-ink-secondary">{review.reply.dateText}</p>
        </div>
      ) : null}
    </li>
  );
}

/**
 * Lista de recenzii de pe pagina produsului: prima pagină vine gata din server (pagină statică, în cache cu eticheta produsului);
 * sortarea și paginarea cer pagina următoare printr-o acțiune de server PUBLICĂ (doar recenzii aprobate, doar câmpuri publice).
 * Primește doar date publice și numele magazinului: niciun email, `customerId` sau `orderId`.
 */
export function ReviewsList({
  productId,
  initial,
  storeName,
}: {
  productId: string;
  initial: PublicReviewsView;
  storeName: string;
}) {
  const [view, setView] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const heading = useRef<HTMLDivElement>(null);

  const load = (sort: ReviewSort, page: number) => {
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await loadProductReviews({ productId, sort, page });
        if (!result.ok) return setProblem(m.loadError);
        setView(result.view);
        heading.current?.focus();
      } catch {
        setProblem(m.loadError);
      }
    });
  };

  return (
    <div className="flex flex-col gap-5" aria-busy={pending}>
      <div
        ref={heading}
        tabIndex={-1}
        className="flex flex-wrap items-center justify-between gap-3 outline-none"
      >
        <label className="flex items-center gap-2 text-sm">
          <span className="text-ink-secondary">{m.sortLabel}</span>
          <select
            value={view.sort}
            disabled={pending}
            onChange={(event) => load(event.target.value as ReviewSort, 1)}
            className="h-(--sf-control-h) rounded-button border border-line-control bg-surface-page px-3 text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
          >
            {REVIEW_SORTS.map((sort) => (
              <option key={sort} value={sort}>
                {m.sort[sort]}
              </option>
            ))}
          </select>
        </label>
        {view.pageCount > 1 ? (
          <p role="status" className="text-sm tabular-nums text-ink-secondary">
            {m.pagination.of(view.page, view.pageCount)}
          </p>
        ) : null}
      </div>
      {problem ? (
        <p role="alert" className="rounded-card bg-tone-problem-bg p-3 text-tone-problem-fg">
          {problem}
        </p>
      ) : null}
      <ul
        aria-label={m.listLabel}
        className={cn("flex flex-col gap-5", pending && "opacity-60")}
        data-review-list
      >
        {view.items.map((review) => (
          <ReviewItem key={review.id} review={review} storeName={storeName} />
        ))}
      </ul>
      {view.pageCount > 1 ? (
        <nav aria-label={m.pagination.label} className="flex items-center justify-between gap-3">
          <StoreButton
            variant="secondary"
            disabled={pending || view.page <= 1}
            onClick={() => load(view.sort, view.page - 1)}
          >
            {m.pagination.previous}
          </StoreButton>
          <StoreButton
            variant="secondary"
            disabled={pending || view.page >= view.pageCount}
            onClick={() => load(view.sort, view.page + 1)}
          >
            {m.pagination.next}
          </StoreButton>
        </nav>
      ) : null}
    </div>
  );
}

export { ReviewItem };
