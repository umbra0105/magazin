"use client";

import Link from "@/components/store-link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Rating, StoreButton, StorePill, Dialog } from "@ecom/ui";
import type { ReviewRejectionReason, ReviewStatus } from "@ecom/core";
import {
  deleteOwnReviewAction,
  setReviewRequestsAction,
} from "@/app/(storefront)/cont/recenzii/actions";
import { getStoreMessages } from "@/messages/store";
import { UntilActive } from "@/components/until-active";

const m = getStoreMessages().reviews.account;
const reasons = getStoreMessages().reviews.reasons;
const product = getStoreMessages().reviews.product;

export interface OwnReviewView {
  id: string;
  productTitle: string;
  productHref: string;
  rating: number;
  title: string | null;
  body: string;
  status: ReviewStatus;
  rejectionReason: ReviewRejectionReason | null;
  isVerified: boolean;
  reply: string | null;
  dateText: string;
}

const TONE = { pending: "warning", approved: "success", rejected: "neutral" } as const;

/** «Recenziile mele»: starea fiecăreia (cu motivul în clar la cele respinse), editare și ștergere cu dialog propriu. */
export function OwnReviewList({
  reviews,
  storeName,
}: {
  reviews: OwnReviewView[];
  storeName: string;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const confirmDelete = () => {
    const target = deleting;
    setDeleting(null);
    if (!target) return;
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await deleteOwnReviewAction({ id: target });
        if (!result.ok) return setProblem(getStoreMessages().reviews.form.errors["generic"] ?? "");
        router.refresh();
      } catch {
        setProblem(getStoreMessages().reviews.form.errors["generic"] ?? "");
      }
    });
  };

  if (reviews.length === 0) return <p className="text-ink-secondary">{m.mine.empty}</p>;
  return (
    <div className="flex flex-col gap-4">
      {problem ? (
        <p role="alert" className="rounded-card bg-tone-problem-bg p-3 text-tone-problem-fg">
          {problem}
        </p>
      ) : null}
      <ul className="flex flex-col gap-4" aria-label={m.mine.title}>
        {reviews.map((review) => (
          <li
            key={review.id}
            className="flex flex-col gap-2 rounded-card bg-card p-4"
            data-own-review
            data-review-status={review.status}
          >
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <Link
                href={review.productHref}
                className="font-semibold underline-offset-2 hover:underline"
              >
                {review.productTitle}
              </Link>
              <StorePill tone={TONE[review.status]} data-own-review-status>
                {m.mine.status[review.status]}
              </StorePill>
              {review.isVerified ? <StorePill tone="info">{m.mine.verified}</StorePill> : null}
            </div>
            <Rating tenths={review.rating * 10} label={product.starsOf(review.rating)} size="sm" />
            {review.title ? <p className="break-words font-medium">{review.title}</p> : null}
            <p className="max-w-prose whitespace-pre-wrap break-words">{review.body}</p>
            <p className="text-sm text-ink-secondary">{m.mine.sent(review.dateText)}</p>
            {review.status === "pending" ? (
              <p className="text-sm text-ink-secondary">{m.mine.pendingHelp}</p>
            ) : null}
            {review.status === "rejected" && review.rejectionReason ? (
              <p
                role="note"
                className="rounded-card bg-surface-page p-3 text-sm"
                data-rejection-reason
              >
                <span className="font-semibold">{m.mine.rejectedBecause}: </span>
                {reasons[review.rejectionReason]}. {m.mine.rejectedHelp}
              </p>
            ) : null}
            {review.reply ? (
              <div className="rounded-card bg-surface-page p-3 text-sm">
                <p className="font-semibold">{m.mine.reply(storeName)}</p>
                <p className="mt-1 whitespace-pre-wrap break-words">{review.reply}</p>
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2 pt-1">
              <Link
                href={`/cont/recenzii/${review.id}`}
                className="inline-flex min-h-11 items-center rounded-button border border-line-control px-4 text-sm font-semibold hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                {m.mine.edit}
              </Link>
              <UntilActive>
                <StoreButton
                  variant="ghost"
                  disabled={pending}
                  onClick={() => setDeleting(review.id)}
                  className="h-11 text-sm"
                >
                  {m.mine.delete}
                </StoreButton>
              </UntilActive>
            </div>
          </li>
        ))}
      </ul>
      <Dialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={m.deleteDialog.title}
        closeLabel={m.deleteDialog.close}
        className="max-w-lg"
      >
        <p>{m.deleteDialog.text}</p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <StoreButton variant="secondary" onClick={() => setDeleting(null)}>
            {m.deleteDialog.cancel}
          </StoreButton>
          <StoreButton onClick={confirmDelete} data-confirm>
            {m.deleteDialog.confirm}
          </StoreButton>
        </div>
      </Dialog>
    </div>
  );
}

/** «Nu mai primi cereri de recenzie» / «Primește din nou cereri de recenzie». */
export function ReviewRequestToggle({ optedOut }: { optedOut: boolean }) {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const toggle = () => {
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await setReviewRequestsAction({ optedOut: !optedOut });
        if (!result.ok) return setProblem(getStoreMessages().reviews.form.errors["generic"] ?? "");
        router.refresh();
      } catch {
        setProblem(getStoreMessages().reviews.form.errors["generic"] ?? "");
      }
    });
  };
  return (
    <section
      aria-labelledby="review-requests-title"
      className="flex flex-col gap-2 border-t border-line-subtle pt-6"
    >
      <h2 id="review-requests-title" className="text-lg font-semibold">
        {m.optOut.title}
      </h2>
      <p className="text-ink-secondary" data-review-requests-state>
        {optedOut ? m.optOut.off : m.optOut.on}
      </p>
      <div>
        <UntilActive>
          <StoreButton
            variant="secondary"
            disabled={pending}
            onClick={toggle}
            data-toggle-review-requests
          >
            {optedOut ? m.optOut.resume : m.optOut.stop}
          </StoreButton>
        </UntilActive>
      </div>
      {problem ? (
        <p role="alert" className="text-tone-problem-fg">
          {problem}
        </p>
      ) : null}
    </section>
  );
}
