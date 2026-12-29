import type { Metadata } from "next";
import { can } from "@ecom/core";
import { Button, Input, Label, TBody, THead, Table, Td, Th, Tr, buttonVariants } from "@ecom/ui";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { formatMoney } from "@/lib/money-input";
import { getSettings } from "@/lib/services";
import { getVoucherAdminService } from "@/lib/voucher-admin-wiring";
import { voucherDebtRange } from "@/lib/voucher-debt-range";
import { getMessages } from "@/messages";

const m = getMessages().admin.vouchers.debt;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

const one = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** Raportul «datorie în vouchere» (Faza 15c, D16). Cere `vouchers.view`; descărcarea cere `vouchers.report.export`. */
export default async function VoucherDebtPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const subject = await requireAdmin({ permission: "vouchers.view", feature: "vouchers" });
  const params = await searchParams;
  const range = voucherDebtRange(one(params["de-la"]), one(params["pana-la"]), new Date());
  const regional = await getSettings().getGroup("regional");
  const report = range.ok ? await getVoucherAdminService().debtReport(subject, range) : null;
  const money = (minor: number) => formatMoney(minor, regional.currency, regional.locale);
  const csv = new URLSearchParams({ "de-la": range.fromText, "pana-la": range.toText });
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      <form method="get" noValidate className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="vd-from">{m.from}</Label>
          <Input
            id="vd-from"
            name="de-la"
            defaultValue={range.fromText}
            placeholder={m.dateHelp}
            maxLength={10}
            className="max-w-40"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="vd-to">{m.to}</Label>
          <Input
            id="vd-to"
            name="pana-la"
            defaultValue={range.toText}
            placeholder={m.dateHelp}
            maxLength={10}
            className="max-w-40"
          />
        </div>
        <Button type="submit" variant="outline">
          {m.show}
        </Button>
        {report && can(subject, "vouchers.report.export") ? (
          <a
            href={`/api/admin/vouchers/debt?${csv.toString()}`}
            className={buttonVariants({ variant: "outline" })}
            data-voucher-debt-export
          >
            {m.export}
          </a>
        ) : null}
      </form>
      {!report ? (
        <p role="alert" className="text-label text-tone-problem-fg">
          {m.dateInvalid}
        </p>
      ) : (
        <>
          {report.byExpiryMonth.length === 0 ? (
            <p className="text-body text-ink-secondary">{m.empty}</p>
          ) : (
            <Table stacked="rows" aria-label={m.title}>
              <THead>
                <Tr>
                  <Th>{m.month}</Th>
                  <Th numeric>{m.count}</Th>
                  <Th numeric>{m.balance}</Th>
                </Tr>
              </THead>
              <TBody>
                {report.byExpiryMonth.map((row) => (
                  <Tr key={row.month}>
                    <Td stack="title">{row.month}</Td>
                    <Td numeric data-label={m.count}>
                      {row.vouchers}
                    </Td>
                    <Td numeric stack="value">
                      {money(row.balanceMinor)}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          )}
          <dl className="grid gap-3 sm:grid-cols-2" data-voucher-debt>
            {(
              [
                ["total", m.total, report.activeMinor],
                ["used", m.used, report.usedMinor],
                ["expired", m.expiredGross, report.expired.grossMinor],
                ["expired-net", m.expiredNet, report.expired.netMinor],
              ] as const
            ).map(([key, label, value]) => (
              <div key={key} className="flex flex-col gap-0.5">
                <dt className="text-label text-ink-secondary">{label}</dt>
                <dd className="text-section tabular-nums" data-debt={key}>
                  {money(value)}
                </dd>
              </div>
            ))}
          </dl>
          <p
            className={
              report.mismatches === 0
                ? "text-label text-ink-secondary"
                : "text-body text-tone-problem-fg"
            }
          >
            {m.mismatches(report.mismatches)}
          </p>
        </>
      )}
    </div>
  );
}
