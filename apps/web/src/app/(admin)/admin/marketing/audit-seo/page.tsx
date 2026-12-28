import type { Metadata } from "next";
import Link from "next/link";
import { AUDIT_ISSUE_TYPES } from "@ecom/core";
import {
  Badge,
  Button,
  EmptyState,
  KpiContent,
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
  kpiCardVariants,
} from "@ecom/ui";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { formatDateTime } from "@/lib/format-date";
import { getSeoAudit } from "@/lib/seo-audit";
import { auditEditorHref } from "@/lib/seo-audit-links";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.seoAudit;
const BASE = "/admin/marketing/audit-seo";

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

type SearchParams = Record<string, string | string[] | undefined>;
const one = (value: string | string[] | undefined): string =>
  (Array.isArray(value) ? value[0] : value) ?? "";

const SERIOUS = new Set(["broken_link", "noindex_page", "no_seo_title", "no_description"]);

const href = (type: string | null, page: number): string => {
  const params = new URLSearchParams();
  if (type) params.set("tip", type);
  if (page > 1) params.set("pagina", String(page));
  const text = params.toString();
  return text === "" ? BASE : `${BASE}?${text}`;
};

/**
 * «Audit SEO» (Faza 17d, docs/17 §13f). Cere `marketing.read`; doar citire: raportul se calculează din baza de date la fiecare
 * deschidere, cu limită de timp și de rânduri, fără cereri în afară.
 */
export default async function SeoAuditPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "marketing.read" });
  const params = await searchParams;
  const pageRaw = Number(one(params["pagina"]));
  const [result, regional] = await Promise.all([
    getSeoAudit().run(subject, {
      type: one(params["tip"]),
      page: Number.isInteger(pageRaw) && pageRaw > 1 ? pageRaw : 1,
    }),
    getSettings().getGroup("regional"),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      {result.truncated ? (
        <p
          role="status"
          className="rounded-lg bg-tone-warning-bg p-3 text-body text-tone-warning-fg"
          data-audit-limited
        >
          {m.limited}
          {result.skipped.length > 0
            ? ` ${m.skipped(result.skipped.map((type) => m.types[type] ?? type).join(", "))}`
            : ""}
        </p>
      ) : null}
      <section aria-label={m.countsLabel}>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4" data-audit-counts>
          {AUDIT_ISSUE_TYPES.map((type) => (
            <Link
              key={type}
              href={href(type, 1)}
              aria-current={result.type === type ? "page" : undefined}
              className={kpiCardVariants({
                tone: SERIOUS.has(type) ? "peach" : "indigo",
                interactive: true,
              })}
              data-audit-count={type}
            >
              <KpiContent label={m.types[type] ?? type} value={result.counts[type]} />
            </Link>
          ))}
        </div>
      </section>
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-body text-ink-secondary" data-audit-generated>
          {m.generatedAt(formatDateTime(result.generatedAt, regional.locale, regional.timezone))}
        </p>
        <Link
          href={href(result.type, result.page)}
          className={buttonVariants({ variant: "outline" })}
        >
          {m.recalc}
        </Link>
      </div>
      <form action={BASE} className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <div className="flex min-w-0 flex-col gap-1 sm:w-72">
          <Label htmlFor="audit-type">{m.filter}</Label>
          <Select id="audit-type" name="tip" defaultValue={result.type ?? ""}>
            <option value="">{m.all}</option>
            {AUDIT_ISSUE_TYPES.map((type) => (
              <option key={type} value={type}>
                {m.types[type]}
              </option>
            ))}
          </Select>
        </div>
        <Button type="submit" variant="outline">
          {m.apply}
        </Button>
        {result.type ? (
          <Link href={BASE} className={buttonVariants({ variant: "ghost" })}>
            {m.reset}
          </Link>
        ) : null}
      </form>
      {result.items.length === 0 ? (
        result.type ? (
          <p className="text-body text-ink-secondary">{m.filtered}</p>
        ) : (
          <EmptyState title={m.empty.title} description={m.empty.description} />
        )
      ) : (
        <Table stacked="rows" aria-label={m.listLabel}>
          <THead>
            <Tr>
              <Th>{m.columns.issue}</Th>
              <Th>{m.columns.entity}</Th>
              <Th priority="secondary">{m.columns.detail}</Th>
            </Tr>
          </THead>
          <TBody>
            {result.items.map((item) => (
              <Tr
                key={`${item.type}-${item.entityKind}-${item.entityId}-${item.detail}`}
                data-audit-issue={item.type}
              >
                <RowHeader stack="badge">
                  <Badge variant={SERIOUS.has(item.type) ? "danger" : "warning"} dot>
                    {m.types[item.type] ?? item.type}
                  </Badge>
                </RowHeader>
                <Td stack="title">
                  <Link
                    href={auditEditorHref(item.entityKind, item.entityId)}
                    className="font-medium text-link hover:underline"
                    title={m.open}
                  >
                    {item.entityLabel}
                  </Link>
                  <span className="mt-1 block text-label text-ink-secondary max-md:hidden">
                    {m.kinds[item.entityKind] ?? item.entityKind}
                  </span>
                </Td>
                <Td
                  priority="secondary"
                  stack="meta"
                  className="min-w-0 flex-1 break-words max-md:truncate"
                >
                  {item.detail}
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      {result.pageCount > 1 ? (
        <nav
          aria-label={m.pagination.label}
          className="flex items-center justify-between gap-3 text-body"
        >
          {result.page > 1 ? (
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={href(result.type, result.page - 1)}
            >
              {m.pagination.previous}
            </Link>
          ) : (
            <span />
          )}
          <span className="tabular-nums text-ink-secondary">
            {m.pagination.of(result.page, result.pageCount)}
          </span>
          {result.page < result.pageCount ? (
            <Link
              className={buttonVariants({ variant: "outline" })}
              href={href(result.type, result.page + 1)}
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
