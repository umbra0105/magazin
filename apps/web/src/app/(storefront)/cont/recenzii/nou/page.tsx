import type { Metadata } from "next";
import Link from "@/components/store-link";
import { notFound, redirect } from "next/navigation";
import { initialDisplayName } from "@ecom/core";
import { getDb } from "@ecom/db";
import { ReviewForm } from "@/components/storefront/reviews/review-form";
import { requireCustomer, requireFlag } from "@/lib/account";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().reviews.form;

export function generateMetadata(): Metadata {
  return { title: m.titleNew };
}
export const dynamic = "force-dynamic";

/**
 * Formularul unei recenzii noi, pentru produsul din `?produs=<adresă>`. Fără sesiune: autentificare și întoarcere aici. Un produs
 * inexistent sau inactiv dă 404; dacă ai deja o recenzie pentru el, te duce la editarea ei. Funcția oprită = 404.
 */
export default async function NewReviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireFlag("reviews");
  const raw = (await searchParams)["produs"];
  const slug = (Array.isArray(raw) ? raw[0] : raw)?.slice(0, 200) ?? "";
  const customer = await requireCustomer(`/cont/recenzii/nou?produs=${encodeURIComponent(slug)}`);
  const db = getDb();
  const product = slug
    ? await db.product.findFirst({
        where: { slug, status: "active" },
        select: { id: true, title: true },
      })
    : null;
  if (!product) notFound();
  const existing = await db.review.findUnique({
    where: { customerId_productId: { customerId: customer.user.id, productId: product.id } },
    select: { id: true },
  });
  if (existing) redirect(`/cont/recenzii/${existing.id}`);
  const settings = await getSettings().getGroup("reviews");
  return (
    <div className="flex flex-col gap-6">
      <h1 className="heading-display text-3xl">{m.titleNew}</h1>
      {!customer.user.emailVerified ? (
        <p role="alert" className="rounded-card bg-tone-problem-bg p-3 text-tone-problem-fg">
          {m.errors["REVIEW_NOT_ELIGIBLE"]}
        </p>
      ) : (
        <ReviewForm
          mode={{ kind: "new", productId: product.id }}
          productTitle={product.title}
          initial={{ rating: 0, title: "", body: "", displayChoice: settings.defaultDisplayName }}
          limits={{ bodyMin: settings.bodyMinLength, bodyMax: settings.bodyMaxLength }}
          namePreview={initialDisplayName(customer.name) ?? getMessages().reviews.anonymous}
        />
      )}
      <Link
        href="/cont/recenzii"
        className="w-fit text-sm underline underline-offset-2 hover:no-underline"
      >
        {m.backToAccount}
      </Link>
    </div>
  );
}
