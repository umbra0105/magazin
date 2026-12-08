import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { DiscountAdminError } from "@ecom/core";
import { CrumbLabel } from "@/components/admin/crumb-labels";
import { DiscountForm } from "@/components/admin/discounts/discount-form";
import { DiscountStats } from "@/components/admin/discounts/discount-stats";
import { requireAdmin } from "@/lib/admin-page";
import { getDiscountAdmin, moneyText, statisticCards } from "@/lib/discount-admin";
import { toDiscountValues } from "@/lib/discount-form";
import { discountFormContext } from "@/lib/discount-form-page";
import { getMessages } from "@/messages";

export const metadata: Metadata = { title: getMessages().admin.discounts.title };
export const dynamic = "force-dynamic";

export default async function DiscountPage({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "discounts.read" });
  const { id } = await params;
  const service = getDiscountAdmin();
  const data = await service.get(subject, id).catch((error: unknown) => {
    if (error instanceof DiscountAdminError) notFound();
    throw error;
  });
  const [stats, money, context] = await Promise.all([
    service.statistics(subject, id),
    moneyText(),
    discountFormContext(subject),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <CrumbLabel label={data.name} />
      <DiscountForm
        // alt cupon (după «Duplică») = formular nou, nu starea celui dinainte
        key={data.id}
        mode="edit"
        discount={{
          id: data.id,
          name: data.name,
          status: data.status,
          isActive: data.isActive,
          used: data.used,
          batchId: data.batchId,
        }}
        initial={toDiscountValues(data)}
        {...context}
      />
      <div className="max-w-3xl">
        <DiscountStats cards={statisticCards(stats, money)} />
      </div>
    </div>
  );
}
