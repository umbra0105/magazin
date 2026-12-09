import { redirect } from "next/navigation";
import { can } from "@ecom/core";
import { requireAdmin } from "@/lib/admin-page";
import { abandonedCartEnabled, newsletterAdminEnabled } from "@/lib/marketing";
import { reviewsEnabled } from "@/lib/reviews";

export const dynamic = "force-dynamic";

/** Adresa grupului «Marketing» duce la primul lui ecran vizibil: reducerile, apoi recenziile, abonații și coșul abandonat (fiecare cu funcția lui pornită). */
export default async function MarketingPage() {
  const subject = await requireAdmin();
  if (can(subject, "discounts.read")) redirect("/admin/marketing/reduceri");
  if (can(subject, "reviews.read") && (await reviewsEnabled()))
    redirect("/admin/marketing/recenzii");
  if (can(subject, "marketing.read") && (await newsletterAdminEnabled()))
    redirect("/admin/marketing/abonati");
  if (can(subject, "marketing.read") && (await abandonedCartEnabled()))
    redirect("/admin/marketing/cos-abandonat");
  redirect("/admin/acces-interzis");
}
