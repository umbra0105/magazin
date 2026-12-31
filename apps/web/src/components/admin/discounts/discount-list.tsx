"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import {
  Badge,
  Button,
  EmptyState,
  Input,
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
import type { DiscountListItem, DiscountStatus } from "@ecom/core";
import { FilterBar } from "@/components/admin/filter-bar";
import { UntilActive } from "@/components/until-active";
import { listDiscounts } from "@/app/(admin)/admin/marketing/reduceri/actions";
import { getMessages } from "@/messages";

const m = getMessages().admin.discounts;
const BASE = "/admin/marketing/reduceri";

export const DISCOUNT_STATUS_VARIANT: Readonly<
  Record<DiscountStatus, "success" | "info" | "warning" | "neutral">
> = {
  active: "success",
  scheduled: "info",
  exhausted: "warning",
  expired: "neutral",
  stopped: "neutral",
};

export type DiscountRow = DiscountListItem & { valueText: string };

export interface DiscountPage {
  items: DiscountRow[];
  total: number;
  page: number;
  pages: number;
}

const intervalText = (start: string, end: string): string =>
  start && end
    ? m.interval.between(start, end)
    : start
      ? m.interval.from(start)
      : end
        ? m.interval.until(end)
        : m.interval.always;

export function DiscountList({
  initial,
  statuses,
  canWrite,
}: {
  initial: DiscountPage;
  statuses: readonly DiscountStatus[];
  canWrite: boolean;
}) {
  const [data, setData] = useState(initial);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  /** Ce s-a cerut ultima dată: butoanele de pagină păstrează căutarea. */
  const [applied, setApplied] = useState({ q: "", status: "" });
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const load = (q: string, chosen: string, page: number) => {
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await listDiscounts({
          ...(q ? { q } : {}),
          ...(chosen ? { status: chosen } : {}),
          page,
        });
        if (!result.ok) return setProblem(m.errors.generic);
        setData(result);
        setApplied({ q, status: chosen });
      } catch {
        setProblem(m.errors.generic);
      }
    });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    load(query.trim(), status, 1);
  };

  const filtered = applied.q !== "" || applied.status !== "";

  return (
    <div className="flex flex-col gap-4" aria-busy={pending}>
      <div className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <form noValidate onSubmit={submit} className="min-w-0 flex-1">
          <UntilActive>
            <FilterBar
              count={applied.status ? 1 : 0}
              search={
                <>
                  <Label htmlFor="discount-search">{m.search}</Label>
                  <Input
                    id="discount-search"
                    value={query}
                    maxLength={120}
                    autoComplete="off"
                    enterKeyHint="search"
                    onChange={(event) => setQuery(event.target.value)}
                  />
                </>
              }
              submit={
                <Button type="submit" variant="outline" disabled={pending}>
                  {m.searchButton}
                </Button>
              }
            >
              <div className="flex min-w-0 flex-col gap-1.5">
                <Label htmlFor="discount-status">{m.statusFilter}</Label>
                <Select
                  id="discount-status"
                  value={status}
                  onChange={(event) => setStatus(event.target.value)}
                >
                  <option value="">{m.allStatuses}</option>
                  {statuses.map((one) => (
                    <option key={one} value={one}>
                      {m.status[one]}
                    </option>
                  ))}
                </Select>
              </div>
            </FilterBar>
          </UntilActive>
        </form>
        {canWrite ? (
          <div className="flex flex-wrap gap-2 max-md:hidden">
            <Link href={`${BASE}/generator`} className={buttonVariants({ variant: "outline" })}>
              {m.generate}
            </Link>
            <Link href={`${BASE}/nou`} className={buttonVariants()}>
              {m.create}
            </Link>
          </div>
        ) : null}
      </div>
      {problem ? (
        <p
          role="alert"
          data-problem
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {problem}
        </p>
      ) : null}
      {data.items.length === 0 ? (
        <EmptyState
          title={m.empty.title}
          description={filtered ? m.empty.filtered : m.empty.text}
          {...(filtered && {
            action: (
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setQuery("");
                  setStatus("");
                  load("", "", 1);
                }}
              >
                {m.empty.reset}
              </Button>
            ),
          })}
        />
      ) : (
        <Table stacked="rows" aria-label={m.title}>
          <THead>
            <Tr>
              <Th>{m.columns.discount}</Th>
              <Th>{m.columns.status}</Th>
              <Th>{m.columns.value}</Th>
              <Th priority="secondary" numeric>
                {m.columns.uses}
              </Th>
              <Th priority="tertiary">{m.columns.interval}</Th>
            </Tr>
          </THead>
          <TBody>
            {data.items.map((row) => (
              <Tr key={row.id} data-discount-row={row.name}>
                <RowHeader stack="title">
                  <Link
                    href={`${BASE}/${row.id}`}
                    className="block break-words rounded font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                  >
                    {row.name}
                  </Link>
                  <span className="block break-all text-label tabular-nums text-ink-secondary">
                    {row.code}
                  </span>
                </RowHeader>
                <Td stack="badge">
                  <Badge variant={DISCOUNT_STATUS_VARIANT[row.status]} data-discount-status>
                    {m.status[row.status]}
                  </Badge>
                </Td>
                <Td stack="value">
                  <span className="whitespace-nowrap tabular-nums">{row.valueText}</span>
                </Td>
                <Td priority="secondary" numeric>
                  {m.uses(row.activeUsages, row.usageLimit)}
                </Td>
                <Td priority="tertiary">{intervalText(row.startsAt, row.endsAt)}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
      {data.pages > 1 ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={pending || data.page <= 1}
            onClick={() => load(applied.q, applied.status, data.page - 1)}
          >
            {m.previous}
          </Button>
          <p role="status" className="text-body tabular-nums">
            {m.pagination(data.page, data.pages)}
          </p>
          <Button
            type="button"
            variant="outline"
            disabled={pending || data.page >= data.pages}
            onClick={() => load(applied.q, applied.status, data.page + 1)}
          >
            {m.next}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
