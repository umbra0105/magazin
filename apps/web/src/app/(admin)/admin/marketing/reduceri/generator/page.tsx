import type { Metadata } from "next";
import { DiscountForm } from "@/components/admin/discounts/discount-form";
import { requireAdmin } from "@/lib/admin-page";
import { emptyDiscountValues } from "@/lib/discount-form";
import { discountFormContext } from "@/lib/discount-form-page";
import { getMessages } from "@/messages";

export const metadata: Metadata = { title: getMessages().admin.discounts.form.generateTitle };
export const dynamic = "force-dynamic";

export default async function GenerateDiscountsPage() {
  const subject = await requireAdmin({ permission: "discounts.write" });
  return (
    <DiscountForm
      mode="generate"
      initial={emptyDiscountValues}
      {...await discountFormContext(subject)}
    />
  );
}
