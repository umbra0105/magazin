import type { Metadata } from "next";
import { findVoucherProduct, readVoucherSettings } from "@ecom/core";
import { getDb } from "@ecom/db";
import { PageHeader } from "@/components/admin/page-header";
import { VoucherSettingsForm } from "@/components/admin/vouchers/voucher-settings-form";
import { requireAdmin } from "@/lib/admin-page";
import { formatMoneyInput } from "@/lib/money-input";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.vouchers.settings;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Setările voucherelor cadou (Faza 15c). Pagina și salvarea cer `vouchers.configure` și flag-ul `vouchers`. */
export default async function VoucherSettingsPage() {
  await requireAdmin({ permission: "vouchers.configure", feature: "vouchers" });
  const [group, effective, product] = await Promise.all([
    getSettings().getGroup("vouchers"),
    readVoucherSettings(getDb()),
    findVoucherProduct(getDb()),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      <VoucherSettingsForm
        canSell={effective.sellable}
        saleProductId={product?.id ?? null}
        initial={{
          taxMode: group.taxMode ?? "",
          validityDays: String(group.validityDays),
          expiryWarningDays: String(group.expiryWarningDays),
          denominations: group.denominations.map((value) => formatMoneyInput(value)).join("; "),
          codePrefix: group.codePrefix,
          consentText: group.consentText,
          attemptWindowMinutes: String(group.attemptWindowMinutes),
          attemptsPerIp: String(group.attemptsPerIp),
          attemptsPerSession: String(group.attemptsPerSession),
        }}
      />
    </div>
  );
}
