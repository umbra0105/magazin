import type { Metadata } from "next";
import Link from "next/link";
import { can, FEED_EXCLUSION_REASONS } from "@ecom/core";
import {
  Badge,
  Button,
  EmptyState,
  Label,
  RowHeader,
  Select,
  TBody,
  THead,
  Table,
  Td,
  Th,
  Tr,
  buttonVariants,
} from "@ecom/ui";
import { FEED_BASE, FeedHeader } from "@/components/admin/feed/feed-header";
import { requireAdmin } from "@/lib/admin-page";
import { getFeedAdmin } from "@/lib/feed-admin";
import { getSettings } from "@/lib/services";
import { formatMoney } from "@/lib/money-input";
import { getMessages } from "@/messages";

const m = getMessages().admin.feed;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? "";

const TONE = {
  over_cap: "danger",
  no_price: "warning",
  price_per_measure: "warning",
  no_image: "warning",
} as const;

const href = (reason: string | null, page: number): string => {
  const params = new URLSearchParams();
  if (reason) params.set("motiv", reason);
  if (page > 1) params.set("pagina", String(page));
  const text = params.toString();
  return text === "" ? `${FEED_BASE}/excluse` : `${FEED_BASE}/excluse?${text}`;
};

/** «Feed Merchant» → «Excluse»: raportul produselor care NU sunt în feed, cu motivul (docs/17 §13b). Nu conține date despre clienți, cost sau stoc. */
export default async function FeedExcludedPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "marketing.read", feature: "merchantFeed" });
  const params = await searchParams;
  const pageRaw = Number(one(params["pagina"]));
  const admin = getFeedAdmin();
  const [list, overview, regional] = await Promise.all([
    admin.listExcluded(subject, {
      reason: one(params["motiv"]),
      page: Number.isInteger(pageRaw) && pageRaw > 1 ? pageRaw : 1,
    }),
    admin.overview(subject),
    getSettings().getGroup("regional"),
  ]);
  const canManage = can(subject, "marketing.manage");

  return (
    <div className="flex flex-col gap-6">
      <FeedHeader
        active="excluded"
        excludedCount={overview.excludedCount}
        warningsCount={overview.barcodeWarningCount}
        canManage={canManage}
      />
      <form
        action={`${FEED_BASE}/excluse`}
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <div className="flex min-w-0 flex-col gap-1 sm:w-64">
          <Label htmlFor="feed-reason">{m.excluded.filter}</Label>
          <Select id="feed-reason" name="motiv" defaultValue={list.reason ?? ""}>
            <option value="">{m.excluded.all}</option>
            {FEED_EXCLUSION_REASONS.map((reason) => (
              <option key={reason} value={reason}>
                {m.reasons[reason]}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="outline">
          {m.excluded.apply}
        </Button>
        {list.reason ? (
          <Link href={href(null, 1)} className={buttonVariants({ variant: "ghost" })}>
            {m.excluded.reset}
          </Link>
        ) : null}
      </form>
      {list.items.length === 0 ? (
        list.reason ? (
          <p className="text-body text-ink-secondary">{m.excluded.filtered}</p>
        ) : (
          <EmptyState title={m.excluded.empty.title} description={m.excluded.empty.description} />
        )
      ) : (
        <Table stacked="rows" aria-label={m.excluded.listLabel}>
          <THead>
            <Tr>
              <Th>{m.excluded.columns.product}</Th>
              <Th>{m.excluded.columns.reason}</Th>
              <Th priority="secondary">{m.excluded.columns.price}</Th>
            </Tr>
          </THead>
          <TBody>
            {list.items.map((row) => (
              <Tr
                key={`${row.productId}-${row.variantId ?? "all"}`}
                data-feed-excluded={row.reason}
              >
                <RowHeader stack="title">
                  <Link
                    href={`/admin/produse/${row.productId}`}
                    className="block font-medium text-link hover:underline"
                    title={m.excluded.edit}
                  >
                    {row.productTitle}
                  </Link>
                  <span className="mt-1 block text-label font-normal text-ink-secondary">
                    {row.sku ? m.excluded.variantSku(row.sku) : m.excluded.wholeProduct}
                  </span>
                </RowHeader>
                <Td stack="value">
                  <Badge variant={TONE[row.reason as keyof typeof TONE] ?? "neutral"} dot>
                    {m.reasons[row.reason] ?? row.reason}
                  </Badge>
                </Td>
                <Td priority="secondary" className="whitespace-nowrap tabular-nums">
                  {row.priceMinor !== null
                    ? formatMoney(row.priceMinor, regional.currency, regional.locale)
                    : ""}
                </Td>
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
              href={href(list.reason, list.page - 1)}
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
              href={href(list.reason, list.page + 1)}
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
