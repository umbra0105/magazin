import type { Metadata } from "next";
import Link from "@/components/store-link";
import { notFound } from "next/navigation";
import { initialDisplayName } from "@ecom/core";
import { ReviewForm } from "@/components/storefront/reviews/review-form";
import { requireCustomer, requireFlag } from "@/lib/account";
import { getReviewService } from "@/lib/reviews";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().reviews.form;

export function generateMetadata(): Metadata {
  return { title: m.titleEdit };
}
export const dynamic = "force-dynamic";

/** Editarea unei recenzii proprii. O recenzie care nu e a ta «nu există» (404), la fel ca una inexistentă. */
export default async function EditReviewPage({ params }: { params: Promise<{ id: string }> }) {
  await requireFlag("reviews");
  const { id } = await params;
  const customer = await requireCustomer(`/cont/recenzii/${encodeURIComponent(id)}`);
  const review = await getReviewService().getOwn(customer.user.id, id);
  if (!review) notFound();
  const settings = await getSettings().getGroup("reviews");
  const preview = initialDisplayName(customer.name) ?? getMessages().reviews.anonymous;
  return (
    <div className="flex flex-col gap-6">
      <h1 className="heading-display text-3xl">{m.titleEdit}</h1>
      <ReviewForm
        mode={{ kind: "edit", id: review.id }}
        productTitle={review.productTitle}
        initial={{
          rating: review.rating,
          title: review.title ?? "",
          body: review.body,
          // alegerea numelui: se arată cea curentă (anonim dacă numele salvat e «Anonim»)
          displayChoice:
            review.displayName === getMessages().reviews.anonymous ? "anonymous" : "initial",
        }}
        limits={{ bodyMin: settings.bodyMinLength, bodyMax: settings.bodyMaxLength }}
        namePreview={preview}
      />
      <Link
        href="/cont/recenzii"
        className="w-fit text-sm underline underline-offset-2 hover:no-underline"
      >
        {m.backToAccount}
      </Link>
    </div>
  );
}
