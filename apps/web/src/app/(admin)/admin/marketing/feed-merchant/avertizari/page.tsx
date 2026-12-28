import type { Metadata } from "next";
import Link from "next/link";
import { can, FEED_BARCODE_WARNING_CODES } from "@ecom/core";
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
import { getMessages } from "@/messages";

const m = getMessages().admin.feed;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? "";

const href = (code: string | null, page: number): string => {
  const params = new URLSearchParams();
  if (code) params.set("tip", code);
  if (page > 1) params.set("pagina", String(page));
  const text = params.toString();
  return text === "" ? `${FEED_BASE}/avertizari` : `${FEED_BASE}/avertizari?${text}`;
};

/** «Feed Merchant» → «Avertizări»: variantele din feed trimise fără cod de bare, cu legătură spre produs (docs/17 §13g). */
export default async function FeedWarningsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "marketing.read", feature: "merchantFeed" });
  const params = await searchParams;
  const pageRaw = Number(one(params["pagina"]));
  const admin = getFeedAdmin();
  const [list, overview] = await Promise.all([
    admin.listWarnings(subject, {
      code: one(params["tip"]),
      page: Number.isInteger(pageRaw) && pageRaw > 1 ? pageRaw : 1,
    }),
    admin.overview(subject),
  ]);
  const canManage = can(subject, "marketing.manage");

  return (
    <div className="flex flex-col gap-6">
      <FeedHeader
        active="warnings"
        excludedCount={overview.excludedCount}
        warningsCount={overview.barcodeWarningCount}
        canManage={canManage}
      />
      <p className="max-w-3xl text-body text-ink-secondary">{m.warnings.help}</p>
      <form
        action={`${FEED_BASE}/avertizari`}
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
      >
        <div className="flex min-w-0 flex-col gap-1 sm:w-64">
          <Label htmlFor="feed-warning">{m.warnings.filter}</Label>
          <Select id="feed-warning" name="tip" defaultValue={list.code ?? ""}>
            <option value="">{m.warnings.all}</option>
            {FEED_BARCODE_WARNING_CODES.map((code) => (
              <option key={code} value={code}>
                {m.warnings.codes[code]}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="outline">
          {m.excluded.apply}
        </Button>
        {list.code ? (
          <Link href={href(null, 1)} className={buttonVariants({ variant: "ghost" })}>
            {m.excluded.reset}
          </Link>
        ) : null}
      </form>
      {list.items.length === 0 ? (
        list.code ? (
          <p className="text-body text-ink-secondary">{m.warnings.filtered}</p>
        ) : (
          <EmptyState title={m.warnings.empty.title} description={m.warnings.empty.description} />
        )
      ) : (
        <Table stacked="rows" aria-label={m.warnings.listLabel}>
          <THead>
            <Tr>
              <Th>{m.warnings.columns.product}</Th>
              <Th>{m.warnings.columns.warning}</Th>
            </Tr>
          </THead>
          <TBody>
            {list.items.map((row) => (
              <Tr key={`${row.productId}-${row.variantId}`} data-feed-warning={row.code}>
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
                  <Badge variant={row.code === "invalid_gtin" ? "warning" : "neutral"} dot>
                    {m.warnings.codes[row.code]}
                  </Badge>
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
              href={href(list.code, list.page - 1)}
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
              href={href(list.code, list.page + 1)}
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
