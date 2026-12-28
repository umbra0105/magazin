import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@ecom/core";
import { NEWSLETTER_SOURCES, NEWSLETTER_STATUSES } from "@ecom/shared/marketing-constants";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Label,
  RowHeader,
  Select,
  VIEW_LIST_CLASS,
  TBody,
  THead,
  Table,
  Td,
  Th,
  Tr,
  buttonVariants,
  tabClass,
} from "@ecom/ui";
import { Ellipsis } from "lucide-react";
import { FilterBar } from "@/components/admin/filter-bar";
import { PhoneHeaderActions } from "@/components/admin/phone/phone-kit";
import { PhoneSheetControl } from "@/components/admin/phone/phone-sheet-control";
import { SubscriberActions } from "@/components/admin/marketing/subscriber-actions";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { formatDateTime } from "@/lib/format-date";
import { getMarketingAdmin } from "@/lib/marketing";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.marketing.subscribers;
const BASE = "/admin/marketing/abonati";
/** Descărcarea listei (CSV): o rută API, nu o pagină. */
const exportHref = (scope: "confirmati" | "toti"): string =>
  `/api/admin/newsletter/export?${new URLSearchParams({ scop: scope }).toString()}`;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? "";

const STATUS_VARIANT = {
  confirmed: "success",
  pending: "warning",
  unsubscribed: "neutral",
} as const;

/** Adresele vederilor (română, ca la celelalte liste). */
const VIEW_PARAM = {
  confirmed: "confirmati",
  pending: "in-asteptare",
  unsubscribed: "dezabonati",
} as const;

interface Query {
  status: (typeof NEWSLETTER_STATUSES)[number] | null;
  source: (typeof NEWSLETTER_SOURCES)[number] | null;
  q: string;
  page: number;
}

const href = (query: Partial<Query>): string => {
  const params = new URLSearchParams();
  if (query.status) params.set("stare", VIEW_PARAM[query.status]);
  if (query.source) params.set("sursa", query.source);
  if (query.q) params.set("q", query.q);
  if (query.page && query.page > 1) params.set("pagina", String(query.page));
  const text = params.toString();
  return text === "" ? BASE : `${BASE}?${text}`;
};

/**
 * Abonații la newsletter (Faza 17c). Cere `marketing.read`; cu funcția `newsletter` oprită nu există (404). Acțiunile (dezabonare,
 * ștergere, descărcarea listei) cer `marketing.manage`. Nu există adăugare manuală și nici import de adrese.
 */
export default async function SubscribersPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "marketing.read", feature: "newsletter" });
  const params = await searchParams;
  const status =
    NEWSLETTER_STATUSES.find(
      (item) => VIEW_PARAM[item as keyof typeof VIEW_PARAM] === one(params["stare"]),
    ) ?? null;
  const source = NEWSLETTER_SOURCES.find((item) => item === one(params["sursa"])) ?? null;
  const q = one(params["q"]).trim().slice(0, 120);
  const pageRaw = Number(one(params["pagina"]));
  const page = Number.isInteger(pageRaw) && pageRaw > 1 ? pageRaw : 1;
  const query: Query = { status, source, q, page };

  const [list, regional] = await Promise.all([
    getMarketingAdmin().listSubscribers(subject, {
      status: status ?? undefined,
      source: source ?? undefined,
      q,
      page,
    }),
    getSettings().getGroup("regional"),
  ]);
  const canManage = can(subject, "marketing.manage");
  const filtered = source !== null || q !== "";
  const total = list.counts.confirmed + list.counts.pending + list.counts.unsubscribed;
  // descărcările și setările: butoane pe calculator, în «⋯» pe telefon
  const tools = (
    <>
      {canManage ? (
        <>
          <a
            href={exportHref("confirmati")}
            className={buttonVariants({ variant: "outline" })}
            data-subscribers-export="confirmed"
          >
            {m.export.confirmed}
          </a>
          <a
            href={exportHref("toti")}
            className={buttonVariants({ variant: "outline" })}
            data-subscribers-export="all"
          >
            {m.export.all}
          </a>
        </>
      ) : null}
      <Link href={`${BASE}/setari`} className={buttonVariants({ variant: "outline" })}>
        {m.settingsLink}
      </Link>
    </>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.title}
        count={list.total}
        description={m.description}
        notes={canManage ? [] : [m.readOnly]}
        phoneActions={<PhoneHeaderActions more={tools} />}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={m.viewsLabel} className={VIEW_LIST_CLASS}>
          <Link
            href={href({ ...query, status: null, page: 1 })}
            aria-current={status === null ? "page" : undefined}
            className={tabClass(status === null)}
          >
            {m.views.all(total)}
          </Link>
          {(["confirmed", "pending", "unsubscribed"] as const).map((item) => (
            <Link
              key={item}
              href={href({ ...query, status: item, page: 1 })}
              aria-current={item === status ? "page" : undefined}
              className={tabClass(item === status)}
            >
              {m.views[item](list.counts[item])}
            </Link>
          ))}
        </nav>
        <div className="flex flex-wrap gap-2 max-md:hidden">{tools}</div>
      </div>
      <form action={BASE}>
        {status ? (
          <input type="hidden" name="stare" value={VIEW_PARAM[status as keyof typeof VIEW_PARAM]} />
        ) : null}
        <FilterBar
          count={source ? 1 : 0}
          search={
            <>
              <Label htmlFor="subscribers-q">{m.filters.q}</Label>
              <Input
                id="subscribers-q"
                name="q"
                defaultValue={q}
                maxLength={120}
                autoComplete="off"
                enterKeyHint="search"
              />
            </>
          }
          submit={
            <Button type="submit" variant="outline">
              {m.filters.apply}
            </Button>
          }
          reset={
            filtered ? (
              <Link href={href({ status })} className={buttonVariants({ variant: "ghost" })}>
                {m.filters.reset}
              </Link>
            ) : null
          }
        >
          <div className="flex min-w-0 flex-col gap-1.5">
            <Label htmlFor="subscribers-source">{m.filters.source}</Label>
            <Select id="subscribers-source" name="sursa" defaultValue={source ?? ""}>
              <option value="">{m.filters.allSources}</option>
              {NEWSLETTER_SOURCES.map((item) => (
                <option key={item} value={item}>
                  {m.source[item]}
                </option>
              ))}
            </Select>
          </div>
        </FilterBar>
      </form>
      {list.items.length === 0 ? (
        filtered || status ? (
          <p className="text-body text-ink-secondary">{m.empty.filtered}</p>
        ) : (
          <EmptyState title={m.empty.title} description={m.empty.description} />
        )
      ) : (
        <Table stacked="rows" aria-label={m.listLabel}>
          <THead>
            <Tr>
              <Th>{m.columns.subscriber}</Th>
              <Th>{m.columns.status}</Th>
              <Th priority="secondary">{m.columns.source}</Th>
              <Th priority="tertiary">{m.columns.consent}</Th>
              {canManage ? <Th>{m.columns.actions}</Th> : null}
            </Tr>
          </THead>
          <TBody>
            {list.items.map((row) => (
              <Tr key={row.id} data-subscriber-row={row.id}>
                <RowHeader stack="title">
                  <span className="block break-all font-medium">{row.email}</span>
                  {row.hasAccount ? (
                    <span className="mt-1 block text-label font-normal text-ink-secondary">
                      {m.withAccount}
                    </span>
                  ) : null}
                </RowHeader>
                <Td stack="badge">
                  <Badge variant={STATUS_VARIANT[row.status]} dot data-subscriber-status>
                    {m.status[row.status]}
                  </Badge>
                </Td>
                <Td priority="secondary">{m.source[row.source]}</Td>
                <Td priority="tertiary" className="whitespace-nowrap">
                  {formatDateTime(row.consentAt, regional.locale, regional.timezone)}
                </Td>
                {canManage ? (
                  <Td stack="end" className="relative z-10">
                    <PhoneSheetControl
                      label={m.actionsFor(row.email)}
                      title={row.email}
                      trigger={<Ellipsis aria-hidden="true" className="size-5" />}
                    >
                      <SubscriberActions id={row.id} unsubscribed={row.status === "unsubscribed"} />
                    </PhoneSheetControl>
                  </Td>
                ) : null}
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      {list.pageCount > 1 ? (
        <nav
          aria-label={m.pagination.label}
          className="flex items-center justify-between gap-3 text-body"
        >
          {list.page > 1 ? (
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={href({ ...query, page: list.page - 1 })}
            >
              {m.pagination.previous}
            </Link>
          ) : (
            <span />
          )}
          <span className="tabular-nums text-ink-secondary">
            {m.pagination.of(list.page, list.pageCount)}
          </span>
          {list.page < list.pageCount ? (
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={href({ ...query, page: list.page + 1 })}
            >
              {m.pagination.next}
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </div>
  );
}
