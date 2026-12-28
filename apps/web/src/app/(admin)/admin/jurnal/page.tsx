import type { Metadata } from "next";
import Link from "next/link";
import { AUDIT_OUTCOMES, AuditQueryService } from "@ecom/core";
import { getDb } from "@ecom/db";
import {
  Button,
  EmptyState,
  Input,
  Label,
  TBody,
  THead,
  Table,
  Td,
  Th,
  Tr,
  buttonVariants,
} from "@ecom/ui";
import { OutcomeBadge } from "@/components/admin/audit/outcome-badge";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { one, type SearchParams } from "@/lib/report-params";
import { getSettings } from "@/lib/services";
import { FilterBar } from "@/components/admin/filter-bar";
import { getMessages } from "@/messages";

const m = getMessages().admin.journal;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

const BASE = "/admin/jurnal";
/** Numele din adresă ale filtrelor. */
const FILTERS = ["de", "pana", "cine", "actiune", "entitate", "id", "rezultat"] as const;

/**
 * Jurnalul de audit: doar citire. Filtrele sunt un formular GET (fără JavaScript). `audit.read` e cerută aici și din nou
 * în serviciu.
 */
export default async function AuditJournalPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const subject = await requireAdmin({ permission: "audit.read" });
  const params = await searchParams;
  const value = Object.fromEntries(
    FILTERS.map((name) => [name, (one(params[name]) ?? "").slice(0, 200)]),
  ) as Record<(typeof FILTERS)[number], string>;
  const regional = await getSettings().getGroup("regional");
  const result = await new AuditQueryService(getDb()).search(
    subject,
    {
      from: value.de,
      to: value.pana,
      actor: value.cine,
      action: value.actiune,
      entity: value.entitate,
      entityId: value.id,
      outcome: value.rezultat,
      page: Number.parseInt(one(params["pagina"]) ?? "1", 10) || 1,
    },
    regional.timezone,
  );
  const when = new Intl.DateTimeFormat(regional.locale, {
    timeZone: regional.timezone,
    dateStyle: "short",
    timeStyle: "medium",
  });
  const pageHref = (page: number) => {
    const next = new URLSearchParams(Object.entries(value).filter(([, current]) => current !== ""));
    if (page > 1) next.set("pagina", String(page));
    const query = next.toString();
    return query ? `${BASE}?${query}` : BASE;
  };
  const text = (name: (typeof FILTERS)[number], label: string, placeholder?: string) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`audit-${name}`}>{label}</Label>
      <Input
        id={`audit-${name}`}
        name={name}
        defaultValue={value[name]}
        placeholder={placeholder}
        autoComplete="off"
        maxLength={200}
      />
    </div>
  );

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.title} description={m.description} />
      <form method="get" action={BASE} noValidate aria-label={m.filters.label} data-audit-filters>
        <FilterBar
          count={FILTERS.filter((name) => name !== "actiune" && value[name] !== "").length}
          search={text("actiune", m.filters.action)}
          submit={<Button type="submit">{m.filters.apply}</Button>}
          reset={
            <Link href={BASE} className={buttonVariants({ variant: "outline" })}>
              {m.filters.reset}
            </Link>
          }
        >
          {text("de", m.filters.from, m.filters.format)}
          {text("pana", m.filters.to, m.filters.format)}
          {text("cine", m.filters.actor)}
          {text("entitate", m.filters.entity)}
          {text("id", m.filters.entityId)}
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="audit-rezultat">{m.filters.outcome}</Label>
            <select
              id="audit-rezultat"
              name="rezultat"
              defaultValue={value.rezultat}
              className="h-(--control-h) rounded-lg border border-line-input bg-surface px-2 text-body focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand max-sm:min-h-11"
            >
              <option value="">{m.filters.anyOutcome}</option>
              {AUDIT_OUTCOMES.map((outcome) => (
                <option key={outcome} value={outcome}>
                  {m.outcomes[outcome]}
                </option>
              ))}
            </select>
          </div>
        </FilterBar>
      </form>
      {result.invalidPeriod && (
        <p
          role="alert"
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {m.invalidPeriod}
        </p>
      )}
      <p className="text-label text-ink-secondary">{m.timeZoneNote(regional.timezone)}</p>
      {result.rows.length === 0 ? (
        <EmptyState title={m.empty} />
      ) : (
        <Table aria-label={m.title} compact stacked>
          <THead>
            <Tr>
              <Th>{m.columns.when}</Th>
              <Th>{m.columns.who}</Th>
              <Th>{m.columns.action}</Th>
              <Th priority="secondary">{m.columns.entity}</Th>
              <Th>{m.columns.outcome}</Th>
              <Th>
                <span className="sr-only">{m.details}</span>
              </Th>
            </Tr>
          </THead>
          <TBody>
            {result.rows.map((row) => (
              <Tr key={row.id} data-audit-row={row.action}>
                <Td className="whitespace-nowrap">{when.format(row.createdAt)}</Td>
                <Td className="break-all">{row.actorLabel ?? m.noActor}</Td>
                <Td stack="title" className="font-mono break-all">
                  {row.action}
                </Td>
                <Td priority="secondary" className="break-all">
                  {row.entity}
                  {row.entityId ? (
                    <span className="block text-label text-ink-secondary">{row.entityId}</span>
                  ) : null}
                </Td>
                <Td>
                  <OutcomeBadge outcome={row.outcome} />
                </Td>
                <Td stack="end">
                  <Link
                    href={`${BASE}/${row.id}`}
                    aria-label={m.detailsOf(row.action)}
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    {m.details}
                  </Link>
                </Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      {(result.page > 1 || result.hasNext) && (
        <nav aria-label={m.page(result.page)} className="flex flex-wrap items-center gap-3">
          {result.page > 1 && (
            <Link
              href={pageHref(result.page - 1)}
              className={buttonVariants({ variant: "outline" })}
            >
              {m.previous}
            </Link>
          )}
          <span className="text-label text-ink-secondary">{m.page(result.page)}</span>
          {result.hasNext && (
            <Link
              href={pageHref(result.page + 1)}
              className={buttonVariants({ variant: "outline" })}
            >
              {m.next}
            </Link>
          )}
        </nav>
      )}
    </div>
  );
}
