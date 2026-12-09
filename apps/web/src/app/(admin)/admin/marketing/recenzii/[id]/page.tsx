import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ReviewError, can } from "@ecom/core";
import { Badge, Rating } from "@ecom/ui";
import { REVIEW_STATUS_VARIANT } from "@/components/admin/reviews/status";
import { ReviewActions, ReviewReply } from "@/components/admin/reviews/review-actions";
import { requireAdmin } from "@/lib/admin-page";
import { formatDateTime } from "@/lib/format-date";
import { getReviewAdmin } from "@/lib/reviews";
import { getSettings } from "@/lib/services";
import { productHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";

const all = getMessages().admin.reviews;
const m = all.detail;
const reasons = getMessages().reviews.reasons;

export const metadata: Metadata = { title: all.title };
export const dynamic = "force-dynamic";

/**
 * O recenzie. Cere `reviews.read`; acțiunile cer `reviews.moderate`. Textul se randează ESCAPAT, cu rânduri noi păstrate (text
 * simplu: nimic din el nu se interpretează ca HTML). Clientul și comanda au legături doar cu `customers.read` / `orders.read`;
 * emailul nu apare niciodată.
 */
export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "reviews.read", feature: "reviews" });
  const { id } = await params;
  const review = await getReviewAdmin()
    .get(subject, id)
    .catch((error: unknown) => {
      if (error instanceof ReviewError && error.code === "REVIEW_NOT_FOUND") notFound();
      throw error;
    });
  const regional = await getSettings().getGroup("regional");
  const when = (date: Date) => formatDateTime(date, regional.locale, regional.timezone);
  const canWrite = can(subject, "reviews.moderate");
  const rows: [string, React.ReactNode][] = [
    [
      m.product,
      <Link
        key="p"
        href={`/admin/produse/${review.product.id}`}
        className="text-link hover:underline"
      >
        {review.product.title}
      </Link>,
    ],
    [
      m.customer,
      review.customerId ? (
        <Link
          key="c"
          href={`/admin/clienti?q=${encodeURIComponent(review.customerName)}`}
          className="text-link hover:underline"
        >
          {review.customerName}
        </Link>
      ) : (
        review.customerName
      ),
    ],
    [m.displayedAs, review.displayName],
    [
      m.verified,
      review.isVerified ? (
        review.order ? (
          <span key="o">
            <Badge variant="info">{m.verified}</Badge>{" "}
            <Link href={`/admin/comenzi/${review.order.id}`} className="text-link hover:underline">
              {review.order.number}
            </Link>
          </span>
        ) : (
          <Badge key="o" variant="info">
            {m.verified}
          </Badge>
        )
      ) : (
        m.notVerified
      ),
    ],
    [m.submitted, when(review.createdAt)],
    ...(review.editedAt ? ([[m.edited, when(review.editedAt)]] as [string, string][]) : []),
    ...(review.moderatedAt ? ([[m.decided, when(review.moderatedAt)]] as [string, string][]) : []),
    ...(review.rejectionReason
      ? ([[m.rejectedBecause, reasons[review.rejectionReason]]] as [string, string][])
      : []),
  ];

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link
          href="/admin/marketing/recenzii"
          className="w-fit rounded text-body text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {m.back}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 break-words text-title">{review.title ?? all.untitled}</h1>
          <Badge variant={REVIEW_STATUS_VARIANT[review.status]} dot data-review-status>
            {all.status[review.status]}
          </Badge>
        </div>
        <Rating tenths={review.rating * 10} label={all.rating(review.rating)}>
          <span className="text-body tabular-nums">{all.rating(review.rating)}</span>
        </Rating>
      </header>
      {canWrite ? (
        <ReviewActions id={review.id} status={review.status} />
      ) : (
        <p className="rounded-lg bg-surface-subtle p-3 text-body">{all.readOnly}</p>
      )}
      {review.hasLink ? (
        <p
          role="note"
          className="rounded-lg bg-tone-warning-bg p-3 text-body text-tone-warning-fg"
          data-has-link
        >
          {m.link}
        </p>
      ) : null}
      <section
        aria-label={m.textLabel}
        className="rounded-lg bg-surface-subtle p-4"
        data-review-text
      >
        <p className="max-w-prose whitespace-pre-wrap break-words text-body">{review.body}</p>
      </section>
      <dl className="grid gap-x-6 gap-y-1 text-body md:grid-cols-[auto_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-secondary">{label}</dt>
            <dd className="mb-2 min-w-0 break-words md:mb-0">{value}</dd>
          </div>
        ))}
      </dl>
      <section
        aria-labelledby="review-reply-title"
        className="flex flex-col gap-3 border-t border-line-subtle pt-4"
      >
        <h2 id="review-reply-title" className="text-heading">
          {m.replySection}
        </h2>
        {review.reply !== null && !canWrite ? (
          <p className="max-w-prose whitespace-pre-wrap break-words rounded-lg bg-surface-subtle p-4 text-body">
            {review.reply}
          </p>
        ) : null}
        {canWrite ? (
          <ReviewReply
            id={review.id}
            current={review.reply}
            canReply={review.status === "approved"}
          />
        ) : review.reply === null ? (
          <p className="text-body text-ink-secondary">{m.noReply}</p>
        ) : null}
      </section>
      <section
        aria-labelledby="review-history-title"
        className="flex flex-col gap-2 border-t border-line-subtle pt-4"
      >
        <h2 id="review-history-title" className="text-heading">
          {m.history}
        </h2>
        {review.history.length === 0 ? (
          <p className="text-body text-ink-secondary">{m.noHistory}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-body" data-review-history>
            {review.history.map((entry, index) => (
              <li key={index}>
                <span className="font-medium">{m.historyEntry[entry.action] ?? entry.action}</span>
                {entry.reason ? ` (${reasons[entry.reason]})` : ""}{" "}
                <span className="text-ink-secondary">
                  {entry.actorLabel ? `${m.historyBy(entry.actorLabel)}, ` : ""}
                  {when(entry.at)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      {review.status === "approved" ? (
        <Link
          href={productHref(review.product.slug)}
          className="w-fit text-body text-link hover:underline"
        >
          {getMessages().reviews.account.mine.view}
        </Link>
      ) : null}
    </div>
  );
}
