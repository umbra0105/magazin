import type { Metadata } from "next";
import Link from "next/link";
import { VOUCHER_STATUSES, can } from "@ecom/core";
import { Badge, TBody, THead, Table, Td, Th, Tr } from "@ecom/ui";
import { PageHeader } from "@/components/admin/page-header";
import { VoucherFilters } from "@/components/admin/vouchers/voucher-filters";
import { requireAdmin } from "@/lib/admin-page";
import { formatDateTime } from "@/lib/format-date";
import { formatMoney } from "@/lib/money-input";
import { parseReportDates } from "@/lib/return-report";
import { getSettings } from "@/lib/services";
import { getVoucherAdminService } from "@/lib/voucher-admin-wiring";
import { VOUCHER_TONES } from "@/lib/voucher-tones";
import { looksLikeVoucherCode } from "@/lib/voucher-search";
import { getMessages } from "@/messages";

const all = getMessages().admin.vouchers;
const m = all.list;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

const PAGE_SIZE = 25;
const one = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

/** Voucherele cadou (Faza 15c), cu codul mascat. Cere `vouchers.view` și flag-ul `vouchers`. */
export default async function VouchersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const subject = await requireAdmin({ permission: "vouchers.view", feature: "vouchers" });
  const params = await searchParams;
  const raw = (one(params["q"]) ?? "").trim().slice(0, 80);
  // un cod pus de mână în adresă nu se folosește la căutare și nu se întoarce în pagină
  const q = looksLikeVoucherCode(raw) ? "" : raw;
  const status = VOUCHER_STATUSES.find((value) => value === one(params["stare"]));
  const dates = parseReportDates(one(params["de-la"]), one(params["pana-la"]));
  const page = Math.max(1, Math.trunc(Number(one(params["pagina"]) ?? "1")) || 1);
  const regional = await getSettings().getGroup("regional");
  const result = dates.ok
    ? await getVoucherAdminService().list(subject, {
        page,
        pageSize: PAGE_SIZE,
        search: q,
        ...(status ? { status } : {}),
        ...(dates.from ? { from: dates.from } : {}),
        ...(dates.to ? { to: dates.to } : {}),
      })
    : { rows: [], total: 0 };
  const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));
  const money = (minor: number) => formatMoney(minor, regional.currency, regional.locale);
  const when = (date: Date) => formatDateTime(date, regional.locale, regional.timezone);
  const linkTo = (target: number) => {
    const query = new URLSearchParams();
    if (q) query.set("q", q);
    if (status) query.set("stare", status);
    if (dates.fromText) query.set("de-la", dates.fromText);
    if (dates.toText) query.set("pana-la", dates.toText);
    query.set("pagina", String(target));
    return `/admin/clienti/vouchere?${query.toString()}`;
  };
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      <VoucherFilters
        canSearchEmail={can(subject, "customers.read_pii")}
        initial={{ q, status: status ?? "", from: dates.fromText, to: dates.toText }}
      />
      {dates.ok ? null : (
        <p role="alert" className="text-label text-tone-problem-fg">
          {m.dateInvalid}
        </p>
      )}
      <p className="text-label text-ink-secondary" data-voucher-total>
        {m.total(result.total)}
      </p>
      {result.rows.length === 0 ? (
        <p className="text-body text-ink-secondary" data-vouchers-empty>
          {m.empty}
        </p>
      ) : (
        <Table stacked="rows" aria-label={m.title}>
          <THead>
            <Tr>
              <Th>{m.columns.code}</Th>
              <Th>{m.columns.status}</Th>
              <Th numeric>{m.columns.balance}</Th>
              <Th numeric>{m.columns.value}</Th>
              <Th>{m.columns.recipient}</Th>
              <Th>{m.columns.created}</Th>
              <Th>{m.columns.expires}</Th>
              <Th>{m.columns.open}</Th>
            </Tr>
          </THead>
          <TBody>
            {result.rows.map((row) => (
              <Tr key={row.id} data-voucher-admin-row={row.maskedCode.slice(-4)}>
                <Td stack="title" className="font-mono">
                  {row.maskedCode}
                </Td>
                <Td stack="badge">
                  <Badge variant={VOUCHER_TONES[row.status] ?? "neutral"}>
                    {all.statuses[row.status] ?? row.status}
                  </Badge>
                </Td>
                <Td numeric stack="value">
                  {money(row.balanceMinor)}
                </Td>
                <Td numeric stack="none">
                  {money(row.initialValueMinor)}
                </Td>
                <Td className="min-w-0 break-all">{row.recipientEmail ?? m.noRecipient}</Td>
                <Td stack="none">{when(row.createdAt)}</Td>
                <Td stack="none">{when(row.expiresAt)}</Td>
                <Td stack="end">
                  <Link href={`/admin/clienti/vouchere/${row.id}`} className="underline">
                    {m.open}
                    <span className="sr-only"> {row.maskedCode.slice(-4)}</span>
                  </Link>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      {pages > 1 ? (
        <nav aria-label={m.pageOf(page, pages)} className="flex items-center gap-4">
          {page > 1 ? (
            <Link href={linkTo(page - 1)} className="underline">
              {m.previous}
            </Link>
          ) : null}
          <span className="text-label text-ink-secondary">{m.pageOf(page, pages)}</span>
          {page < pages ? (
            <Link href={linkTo(page + 1)} className="underline">
              {m.next}
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
