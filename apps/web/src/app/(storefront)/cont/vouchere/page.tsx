import type { Metadata } from "next";
import { listCustomerVouchers } from "@ecom/core";
import { getDb } from "@ecom/db";
import { StoreCard, StorePill, type StorePillTone } from "@ecom/ui";
import { getAccountFormat } from "@/lib/account-format";
import { requireCustomer } from "@/lib/account";
import { requireFeature } from "@/lib/features";
import { getMessages } from "@/messages";

const m = getMessages().account.vouchers;

export function generateMetadata(): Metadata {
  return { title: m.title };
}
export const dynamic = "force-dynamic";

const TONES: Record<string, StorePillTone> = {
  active: "success",
  used: "info",
  expired: "warning",
  cancelled: "problem",
};

/**
 * «Voucherele mele» (Faza 15c): voucherele trimise pe emailul verificat al contului, cu soldul și termenul. Codul întreg nu
 * apare aici: e în emailul cu care a venit voucherul.
 */
export default async function AccountVouchersPage() {
  await requireFeature("vouchers");
  const { user } = await requireCustomer("/cont/vouchere");
  const [format, vouchers] = await Promise.all([
    getAccountFormat(),
    listCustomerVouchers(getDb(), user),
  ]);
  return (
    <div className="flex flex-col gap-6" data-account-vouchers>
      <header className="flex flex-col gap-2">
        <h1 className="heading-display text-3xl sm:text-4xl">{m.title}</h1>
        <p className="max-w-prose text-ink-secondary">{m.lede}</p>
      </header>
      {!user.emailVerified ? (
        <p className="max-w-prose" role="note">
          {m.verifyFirst}
        </p>
      ) : vouchers.length === 0 ? (
        <p className="text-ink-secondary" data-vouchers-empty>
          {m.empty}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {vouchers.map((voucher, index) => (
            <li key={`${voucher.lastFour}-${index}`}>
              <StoreCard
                className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
                data-voucher-row={voucher.lastFour}
              >
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="flex flex-wrap items-center gap-2 text-lg font-semibold">
                    {m.name(voucher.lastFour)}
                    <StorePill tone={TONES[voucher.status] ?? "info"}>
                      {m.statuses[voucher.status] ?? voucher.status}
                    </StorePill>
                  </p>
                  <p className="text-sm text-ink-secondary">
                    {m.value(format.money(voucher.valueMinor))} ·{" "}
                    {m.expires(format.date(voucher.expiresAt))}
                  </p>
                </div>
                <p className="shrink-0 text-lg tabular-nums" data-voucher-balance>
                  {m.balance(format.money(voucher.balanceMinor))}
                </p>
              </StoreCard>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
