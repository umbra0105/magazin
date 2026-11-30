import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can } from "@ecom/core";
import { Badge, TBody, THead, Table, Td, Th, Tr } from "@ecom/ui";
import { CrumbLabel } from "@/components/admin/crumb-labels";
import { PageHeader } from "@/components/admin/page-header";
import { VoucherActions } from "@/components/admin/vouchers/voucher-actions";
import { requireAdmin } from "@/lib/admin-page";
import { formatDateTime } from "@/lib/format-date";
import { formatMoney } from "@/lib/money-input";
import { getSettings } from "@/lib/services";
import { getVoucherAdminService } from "@/lib/voucher-admin-wiring";
import { VOUCHER_TONES } from "@/lib/voucher-tones";
import { getMessages } from "@/messages";

const all = getMessages().admin.vouchers;
const m = all.detail;

export const metadata: Metadata = { title: all.list.title };
export const dynamic = "force-dynamic";

/** Fișa unui voucher (Faza 15c): date, registru și acțiuni. Cere `vouchers.view` și flag-ul `vouchers`. */
export default async function VoucherDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "vouchers.view", feature: "vouchers" });
  const { id } = await params;
  const [voucher, regional] = await Promise.all([
    getVoucherAdminService().detail(subject, id),
    getSettings().getGroup("regional"),
  ]);
  if (!voucher) notFound();
  const money = (minor: number) => formatMoney(minor, regional.currency, regional.locale);
  const when = (date: Date) => formatDateTime(date, regional.locale, regional.timezone);
  const facts: Array<[string, React.ReactNode]> = [
    [
      m.status,
      <Badge key="status" variant={VOUCHER_TONES[voucher.status] ?? "neutral"}>
        {all.statuses[voucher.status] ?? voucher.status}
      </Badge>,
    ],
    [m.balance, <span key="balance">{money(voucher.balanceMinor)}</span>],
    [m.value, money(voucher.initialValueMinor)],
    [m.recipient, voucher.recipientEmail ?? all.list.noRecipient],
    [m.message, voucher.message ?? all.list.noRecipient],
    [m.created, when(voucher.createdAt)],
    [m.expires, when(voucher.expiresAt)],
    [
      m.order,
      voucher.orderId && voucher.orderNumber && can(subject, "orders.read") ? (
        <Link key="order" href={`/admin/comenzi/${voucher.orderId}`} className="underline">
          {voucher.orderNumber}
        </Link>
      ) : (
        (voucher.orderNumber ?? m.noOrder)
      ),
    ],
    ...(voucher.warnedAt
      ? ([[m.warned, when(voucher.warnedAt)]] as Array<[string, React.ReactNode]>)
      : []),
  ];
  return (
    <div className="flex max-w-5xl flex-col gap-6">
      <CrumbLabel label={`…${voucher.lastFour}`} />
      <p>
        <Link href="/admin/clienti/vouchere" className="text-label underline">
          {m.back}
        </Link>
      </p>
      <PageHeader title={m.title(voucher.maskedCode)} />
      <dl className="grid gap-3 sm:grid-cols-2" data-voucher-facts>
        {facts.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5">
            <dt className="text-label text-ink-secondary">{label}</dt>
            <dd className="break-words text-body">{value}</dd>
          </div>
        ))}
      </dl>
      <VoucherActions
        voucherId={voucher.id}
        canReveal={can(subject, "vouchers.reveal_code")}
        canAdjust={voucher.canAdjust && can(subject, "vouchers.adjust")}
        canCancel={voucher.canCancel && can(subject, "vouchers.cancel")}
        canWithdraw={
          voucher.canWithdraw && can(subject, "vouchers.cancel") && can(subject, "payments.refund")
        }
      />
      <section aria-labelledby="ledger-title" className="flex flex-col gap-2">
        <h2 id="ledger-title" className="text-section">
          {m.ledger}
        </h2>
        <p className="text-label text-ink-secondary">{m.ledgerHelp}</p>
        <Table stacked aria-label={m.ledger}>
          <THead>
            <Tr>
              <Th>{m.columns.when}</Th>
              <Th>{m.columns.type}</Th>
              <Th numeric>{m.columns.amount}</Th>
              <Th numeric>{m.columns.after}</Th>
              <Th>{m.columns.order}</Th>
              <Th>{m.columns.who}</Th>
              <Th>{m.columns.reason}</Th>
            </Tr>
          </THead>
          <TBody>
            {voucher.movements.map((movement, index) => (
              <Tr key={index} data-voucher-movement={movement.type}>
                <Td>{when(movement.createdAt)}</Td>
                <Td>{all.movements[movement.type] ?? movement.type}</Td>
                <Td numeric>{money(movement.amountMinor)}</Td>
                <Td numeric>{money(movement.balanceAfterMinor)}</Td>
                <Td>{movement.orderNumber ?? m.noOrder}</Td>
                <Td>{movement.actorName ?? all.system}</Td>
                <Td className="break-words">
                  {movement.reason === "forfeit" ? all.forfeitReason : (movement.reason ?? "")}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      </section>
    </div>
  );
}
