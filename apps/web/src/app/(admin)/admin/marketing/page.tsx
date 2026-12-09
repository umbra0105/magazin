import { redirect } from "next/navigation";
import { can } from "@ecom/core";
import { requireAdmin } from "@/lib/admin-page";
import { reviewsEnabled } from "@/lib/reviews";

export const dynamic = "force-dynamic";

/** Adresa grupului «Marketing» duce la primul lui ecran vizibil: reducerile, iar fără dreptul acesta, recenziile (cu funcția pornită). */
export default async function MarketingPage() {
  const subject = await requireAdmin();
  if (can(subject, "discounts.read")) redirect("/admin/marketing/reduceri");
  if (can(subject, "reviews.read") && (await reviewsEnabled()))
    redirect("/admin/marketing/recenzii");
  redirect("/admin/acces-interzis");
}
