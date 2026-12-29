import type { Metadata } from "next";
import Link from "next/link";
import { REVIEW_STATUSES, can, type ReviewStatus } from "@ecom/core";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  Label,
  Rating,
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
import { PageHeader } from "@/components/admin/page-header";
import { REVIEW_STATUS_VARIANT, REVIEW_VIEW_PARAM } from "@/components/admin/reviews/status";
import { requireAdmin } from "@/lib/admin-page";
import { formatDateTime } from "@/lib/format-date";
import { getReviewAdmin } from "@/lib/reviews";
import { getSettings } from "@/lib/services";
import { FilterBar } from "@/components/admin/filter-bar";
import { getMessages } from "@/messages";

const m = getMessages().admin.reviews;
const BASE = "/admin/marketing/recenzii";

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? "";

interface Query {
  status: ReviewStatus;
  stars: number | null;
  link: boolean;
  product: string;
  page: number;
}

const href = (query: Partial<Query>): string => {
  const params = new URLSearchParams();
  if (query.status && query.status !== "pending")
    params.set("stare", REVIEW_VIEW_PARAM[query.status]);
  if (query.stars) params.set("stele", String(query.stars));
  if (query.link) params.set("link", "1");
  if (query.product) params.set("produs", query.product);
  if (query.page && query.page > 1) params.set("pagina", String(query.page));
  const text = params.toString();
  return text === "" ? BASE : `${BASE}?${text}`;
};

/**
 * Recenziile de moderat (Faza 17b). Cere `reviews.read`; cu funcția oprită nu există (404). Implicit «În așteptare», cele mai
 * vechi primele. Un contor pe stele arată recenziile PUBLICATE, ca să se vadă dacă s-au publicat și cele negative; nu există nicio
 * acțiune în masă după stele.
 */
export default async function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "reviews.read", feature: "reviews" });
  const params = await searchParams;
  const status =
    REVIEW_STATUSES.find((item) => REVIEW_VIEW_PARAM[item] === one(params["stare"])) ?? "pending";
  const starsRaw = Number(one(params["stele"]));
  const stars = Number.isInteger(starsRaw) && starsRaw >= 1 && starsRaw <= 5 ? starsRaw : null;
  const link = one(params["link"]) === "1";
  const product = one(params["produs"]).trim().slice(0, 100);
  const pageRaw = Number(one(params["pagina"]));
  const page = Number.isInteger(pageRaw) && pageRaw > 1 ? pageRaw : 1;
  const query: Query = { status, stars, link, product, page };

  const [list, regional] = await Promise.all([
    getReviewAdmin().list(subject, {
      status,
      stars: stars ?? undefined,
      hasLink: link,
      productQuery: product,
      page,
    }),
    getSettings().getGroup("regional"),
  ]);
  const filtered = stars !== null || link || product !== "";
  const canWrite = can(subject, "reviews.moderate");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={m.title}
        count={list.total}
        description={m.description}
        notes={canWrite ? [] : [m.readOnly]}
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label={m.viewsLabel} className={VIEW_LIST_CLASS}>
          {REVIEW_STATUSES.map((item) => (
            <Link
              key={item}
              href={href({ ...query, status: item, page: 1 })}
              aria-current={item === status ? "page" : undefined}
              className={tabClass(item === status)}
            >
              {m.views[item](list.statusCounts[item])}
            </Link>
          ))}
        </nav>
        <Link href={`${BASE}/setari`} className={buttonVariants({ variant: "outline" })}>
          {m.settingsLink}
        </Link>
      </div>
      <form action={BASE}>
        {status !== "pending" ? (
          <input type="hidden" name="stare" value={REVIEW_VIEW_PARAM[status]} />
        ) : null}
        <FilterBar
          count={(stars ? 1 : 0) + (link ? 1 : 0)}
          search={
            <>
              <Label htmlFor="reviews-product">{m.filters.product}</Label>
              <Input
                id="reviews-product"
                name="produs"
                defaultValue={product}
                maxLength={100}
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
            <Label htmlFor="reviews-stars">{m.filters.stars}</Label>
            <Select id="reviews-stars" name="stele" defaultValue={stars ? String(stars) : ""}>
              <option value="">{m.filters.allStars}</option>
              {[5, 4, 3, 2, 1].map((n) => (
                <option key={n} value={n}>
                  {m.filters.star(n)}
                </option>
              ))}
            </Select>
          </div>
          <label className="flex min-h-11 items-center gap-2 text-body md:min-h-9">
            <input
              type="checkbox"
              name="link"
              value="1"
              defaultChecked={link}
              className="size-4 accent-brand"
            />
            {m.filters.hasLink}
          </label>
        </FilterBar>
      </form>
      <section
        aria-label={m.approvedByStars.title}
        className="flex flex-col gap-2 rounded-lg bg-surface-subtle p-3"
      >
        <p className="text-label text-ink-secondary">
          <span className="font-medium text-ink">{m.approvedByStars.title}.</span>{" "}
          {m.approvedByStars.help}
        </p>
        <ul className="flex flex-wrap gap-2" data-approved-by-stars>
          {([5, 4, 3, 2, 1] as const).map((n) => (
            <li key={n} data-stars={n}>
              <Badge variant="neutral">
                {m.filters.star(n)}: <span className="tabular-nums">{list.approvedByStars[n]}</span>
              </Badge>
            </li>
          ))}
        </ul>
      </section>
      {list.items.length === 0 ? (
        filtered ? (
          <p className="text-body text-ink-secondary">{m.empty.filtered}</p>
        ) : (
          <EmptyState
            title={m.empty.title}
            description={status === "pending" ? m.empty.pending : m.empty.other}
          />
        )
      ) : (
        <Table stacked="rows" aria-label={m.listLabel}>
          <THead>
            <Tr>
              <Th>{m.columns.review}</Th>
              <Th>{m.columns.status}</Th>
              <Th priority="secondary">{m.columns.product}</Th>
              <Th priority="secondary">{m.columns.date}</Th>
            </Tr>
          </THead>
          <TBody>
            {list.items.map((row) => (
              <Tr key={row.id} data-review-row={row.id}>
                <RowHeader stack="title">
                  <Link
                    href={`${BASE}/${row.id}`}
                    prefetch={false}
                    className="block break-words rounded font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    {row.title ?? m.untitled}
                  </Link>
                  <Rating
                    tenths={row.rating * 10}
                    label={m.rating(row.rating)}
                    size="sm"
                    className="mt-1"
                  >
                    <span className="text-label tabular-nums text-ink-secondary">
                      {m.rating(row.rating)}
                    </span>
                  </Rating>
                  <span className="mt-1 block max-w-prose break-words text-label font-normal text-ink-secondary max-md:hidden">
                    {row.excerpt}
                  </span>
                  <span className="mt-1 flex flex-wrap gap-1.5 max-md:hidden">
                    {row.isVerified ? (
                      <Badge variant="info">{m.badges.verified}</Badge>
                    ) : (
                      <Badge variant="neutral">{m.badges.unverified}</Badge>
                    )}
                    {row.hasLink ? <Badge variant="warning">{m.badges.link}</Badge> : null}
                    {row.hasReply ? <Badge variant="neutral">{m.badges.reply}</Badge> : null}
                  </span>
                </RowHeader>
                <Td stack="value">
                  <Badge variant={REVIEW_STATUS_VARIANT[row.status]} dot data-review-status>
                    {m.status[row.status]}
                  </Badge>
                </Td>
                <Td priority="secondary" className="break-words">
                  {row.productTitle}
                </Td>
                <Td priority="secondary" className="whitespace-nowrap">
                  {formatDateTime(row.createdAt, regional.locale, regional.timezone)}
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
