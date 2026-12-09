import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/admin-page";

export const dynamic = "force-dynamic";

/** Adresa grupului «Marketing» duce la primul lui ecran. */
export default async function MarketingPage() {
  await requireAdmin({ permission: "discounts.read" });
  redirect("/admin/marketing/reduceri");
}
