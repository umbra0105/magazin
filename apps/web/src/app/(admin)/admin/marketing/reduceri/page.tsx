import type { Metadata } from "next";
import Link from "next/link";
import { buttonVariants } from "@ecom/ui";
import { can, DISCOUNT_STATUSES } from "@ecom/core";
import { DiscountList } from "@/components/admin/discounts/discount-list";
import { DiscountStats } from "@/components/admin/discounts/discount-stats";
import { PhoneHeaderActions } from "@/components/admin/phone/phone-kit";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import {
  discountValueText,
  getDiscountAdmin,
  moneyText,
  statisticCards,
} from "@/lib/discount-admin";
import { getMessages } from "@/messages";

const m = getMessages().admin.discounts;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Cupoanele. Cere `discounts.read`; scrierile cer `discounts.write` (verificat pe server la fiecare acțiune). */
export default async function DiscountsPage() {
  const subject = await requireAdmin({ permission: "discounts.read" });
  const service = getDiscountAdmin();
  const [list, stats, money] = await Promise.all([
    service.list(subject, {}),
    service.statistics(subject),
    moneyText(),
  ]);
  const canWrite = can(subject, "discounts.write");
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.title}
        count={list.total}
        description={m.description}
        notes={canWrite ? [] : [m.readOnly]}
        {...(canWrite && {
          phoneActions: (
            <PhoneHeaderActions
              add={{ href: "/admin/marketing/reduceri/nou", label: m.create }}
              more={
                <Link
                  href="/admin/marketing/reduceri/generator"
                  className={buttonVariants({ variant: "outline" })}
                >
                  {m.generate}
                </Link>
              }
            />
          ),
        })}
      />
      {/* pe telefon cifrele stau sub listă: lista începe cât mai sus */}
      <div className="max-md:order-last">
        <DiscountStats cards={statisticCards(stats, money)} />
      </div>
      <DiscountList
        initial={{
          ...list,
          items: list.items.map((item) => ({ ...item, valueText: discountValueText(item, money) })),
        }}
        statuses={[...DISCOUNT_STATUSES]}
        canWrite={canWrite}
      />
    </div>
  );
}
