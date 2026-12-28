import type { Metadata } from "next";
import Link from "next/link";
import { WITHDRAWAL_VIEWS } from "@ecom/core";
import { Badge, Button, Label, Select, TBody, THead, Table, Td, Th, Tr } from "@ecom/ui";
import { PageHeader } from "@/components/admin/page-header";
import { WithdrawalCheck } from "@/components/admin/returns/withdrawal-check";
import { requireAdmin } from "@/lib/admin-page";
import { formatDateTime } from "@/lib/format-date";
import { getSettings } from "@/lib/services";
import { getWithdrawalService } from "@/lib/withdrawal";
import { FilterBar } from "@/components/admin/filter-bar";
import { getMessages } from "@/messages";

const m = getMessages().admin.returns.withdrawals;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

const one = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** Declarațiile de retragere din vitrină (OUG 34/2014 art. 11^1). Citire cu `returns.view`. */
export default async function WithdrawalsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const subject = await requireAdmin({ permission: "returns.view" });
  const params = await searchParams;
  const view = WITHDRAWAL_VIEWS.find((value) => value === one(params["stare"])) ?? "open";
  const regional = await getSettings().getGroup("regional");
  const list = await getWithdrawalService().list(subject, {
    view,
    page: one(params["pagina"]),
  });
  const link = (target: number): string => {
    const qs = new URLSearchParams();
    if (view !== "open") qs.set("stare", view);
    if (target > 1) qs.set("pagina", String(target));
    const text = qs.toString();
    return text ? `/admin/comenzi/retrageri?${text}` : "/admin/comenzi/retrageri";
  };
  return (
    <div className="flex max-w-6xl flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      <form method="get" noValidate>
        <FilterBar
          count={0}
          submit={
            <Button type="submit" variant="outline">
              {m.filter}
            </Button>
          }
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="withdrawal-view">{m.view}</Label>
            <Select id="withdrawal-view" name="stare" defaultValue={view}>
              {WITHDRAWAL_VIEWS.map((value) => (
                <option key={value} value={value}>
                  {m.views[value]}
                </option>
              ))}
            </Select>
          </div>
        </FilterBar>
      </form>
      {list.rows.length === 0 ? (
        <p className="text-body text-ink-secondary" data-withdrawals-empty>
          {m.empty}
        </p>
      ) : (
        <Table stacked="rows" aria-label={m.title}>
          <THead>
            <Tr>
              <Th priority="primary">{m.cols.number}</Th>
              <Th priority="primary">{m.cols.order}</Th>
              <Th priority="primary">{m.cols.check}</Th>
              <Th priority="secondary">{m.cols.name}</Th>
              <Th priority="secondary">{m.cols.submitted}</Th>
              <Th priority="secondary">{m.cols.state}</Th>
            </Tr>
          </THead>
          <TBody>
            {list.rows.map((row) => (
              <Tr key={row.id} data-withdrawal-row>
                <Td stack="title">
                  <Link href={`/admin/comenzi/retrageri/${row.id}`} className="underline">
                    {row.number}
                  </Link>
                </Td>
                <Td className="relative z-10">
                  {row.orderId && row.orderNumber ? (
                    <Link href={`/admin/comenzi/${row.orderId}`} className="underline">
                      {row.orderNumber}
                    </Link>
                  ) : (
                    <span className="break-all">{row.orderRef}</span>
                  )}
                </Td>
                <Td stack="badge">
                  <WithdrawalCheck row={row} />
                </Td>
                <Td priority="secondary">{row.name || m.hidden}</Td>
                <Td priority="secondary">
                  {formatDateTime(row.submittedAt, regional.locale, regional.timezone)}
                </Td>
                <Td priority="secondary">
                  <Badge variant={row.handledAt ? "neutral" : "info"}>
                    {row.handledAt ? m.state.handled : m.state.open}
                  </Badge>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      <nav className="flex gap-4 text-body" aria-label={m.title}>
        {list.page > 1 ? <Link href={link(list.page - 1)}>‹</Link> : null}
        {list.page < list.pageCount ? <Link href={link(list.page + 1)}>›</Link> : null}
      </nav>
    </div>
  );
}
