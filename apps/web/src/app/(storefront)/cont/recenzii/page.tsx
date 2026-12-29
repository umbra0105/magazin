import type { Metadata } from "next";
import Link from "@/components/store-link";
import { isReviewRequestOptedOut } from "@ecom/core";
import { getDb } from "@ecom/db";
import {
  OwnReviewList,
  ReviewRequestToggle,
} from "@/components/storefront/reviews/account-reviews";
import { requireCustomer, requireFlag } from "@/lib/account";
import { getReviewService } from "@/lib/reviews";
import { getSettings } from "@/lib/services";
import { getStorefrontChrome } from "@/lib/storefront-chrome";
import { productHref } from "@/lib/storefront-urls";
import { getMessages } from "@/messages";

const m = getMessages().reviews.account;

export function generateMetadata(): Metadata {
  return { title: m.title };
}
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * «Recenziile mele» (Faza 17b): produsele livrate de evaluat, recenziile proprii cu starea lor (și motivul, la cele respinse) și
 * comutatorul cererilor de recenzie. Fără funcția `reviews` pornită, pagina nu există (404). Clientul vede DOAR ce e al lui.
 */
export default async function AccountReviewsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  await requireFlag("reviews");
  const customer = await requireCustomer("/cont/recenzii");
  const result = (await searchParams)["rezultat"];
  const service = getReviewService();
  const [own, toReview, optedOut, regional, chrome] = await Promise.all([
    service.listOwn(customer.user.id),
    service.listToReview(customer.user.id),
    isReviewRequestOptedOut(getDb(), customer.user.id),
    getSettings().getGroup("regional"),
    getStorefrontChrome(),
  ]);
  const day = new Intl.DateTimeFormat(regional.locale, {
    dateStyle: "long",
    timeZone: regional.timezone,
  });
  const form = getMessages().reviews.form;
  return (
    <div className="flex flex-col gap-8">
      <header className="flex flex-col gap-2">
        <h1 className="heading-display text-3xl">{m.title}</h1>
        <p className="text-ink-secondary">{m.lede}</p>
      </header>
      {result === "noua" || result === "editata" ? (
        <p
          role="status"
          data-review-result
          className="rounded-card bg-tone-success-bg p-3 text-tone-success-fg"
        >
          {result === "noua" ? form.successNew : form.successEdit}
        </p>
      ) : null}
      <section aria-labelledby="to-review-title" className="flex flex-col gap-3">
        <h2 id="to-review-title" className="text-lg font-semibold">
          {m.toReview.title}
        </h2>
        {toReview.length === 0 ? (
          <p className="text-ink-secondary">{m.toReview.empty}</p>
        ) : (
          <ul className="flex flex-col gap-2" data-to-review>
            {toReview.map((item) => (
              <li
                key={item.productId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-card p-4"
              >
                <Link
                  href={productHref(item.slug)}
                  className="font-medium underline-offset-2 hover:underline"
                >
                  {item.title}
                </Link>
                <Link
                  href={`/cont/recenzii/nou?produs=${encodeURIComponent(item.slug)}`}
                  className="inline-flex min-h-11 items-center rounded-button border border-line-control px-4 text-sm font-semibold hover:bg-card-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {m.toReview.write}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section aria-labelledby="mine-title" className="flex flex-col gap-3">
        <h2 id="mine-title" className="text-lg font-semibold">
          {m.mine.title}
        </h2>
        <OwnReviewList
          storeName={chrome.storeName}
          reviews={own.map((review) => ({
            id: review.id,
            productTitle: review.productTitle,
            productHref: productHref(review.productSlug),
            rating: review.rating,
            title: review.title,
            body: review.body,
            status: review.status,
            rejectionReason: review.rejectionReason,
            isVerified: review.isVerified,
            reply: review.reply,
            dateText: day.format(review.createdAt),
          }))}
        />
      </section>
      <ReviewRequestToggle optedOut={optedOut} />
    </div>
  );
}
