import Link from "next/link";
import { ChevronRight } from "lucide-react";
import type { DashboardIndicators } from "@ecom/core";
import { cn } from "@ecom/ui";
import { formatShortWhen } from "@/lib/format-date";
import { getMessages } from "@/messages";

const m = getMessages().admin.dashboard.todo;
const reports = getMessages().admin.reports.dashboard;

type Tone = "info" | "problem" | "warning" | "neutral";
const TONE: Record<Tone, string> = {
  info: "bg-tone-info-bg text-tone-info-fg",
  problem: "bg-tone-problem-bg text-tone-problem-fg",
  warning: "bg-tone-warning-bg text-tone-warning-fg",
  neutral: "bg-tone-neutral-bg text-tone-neutral-fg",
};

interface Row {
  key: string;
  count: number;
  tone: Tone;
  label: string;
  detail: string;
  href: string;
  /** Cardul «Colete întârziate» rămâne un indicator, ca înainte. */
  indicator?: boolean;
}

/**
 * «De rezolvat acum»: rândurile pe care utilizatorul are voie să le vadă, fiecare cu cifra și legătura spre lista filtrată pe
 * care o numără. O sursă care nu se poate încărca spune asta; restul rămâne.
 */
export function TodoCard({
  indicators,
  money,
  locale,
  timeZone,
  now,
  className,
}: {
  indicators: DashboardIndicators;
  money: (minor: number) => string;
  locale: string;
  timeZone: string;
  now: Date;
  className?: string;
}) {
  const rows: Row[] = [];
  const failures: string[] = [];
  const { orders, contactNew, reviewsPending, lateShipments } = indicators;

  if (orders?.ok) {
    const queue = orders.value;
    rows.push(
      {
        key: "process",
        count: queue.toProcess,
        tone: "info",
        label: m.toProcess,
        detail: queue.oldestToProcessAt
          ? m.oldest(
              formatShortWhen(queue.oldestToProcessAt, now, {
                locale,
                timeZone,
                today: m.today,
                yesterday: m.yesterday,
              }),
            )
          : m.nothing,
        href: "/admin/comenzi?vedere=de-procesat",
      },
      {
        key: "attention",
        count: queue.attention,
        tone: "problem",
        label: m.attention,
        detail: m.attentionDetail,
        href: "/admin/comenzi?vedere=atentie",
      },
      {
        key: "payment",
        count: queue.paymentPending,
        tone: "warning",
        label: m.paymentPending,
        detail:
          queue.pendingTotalMinor !== undefined
            ? m.toCollect(money(queue.pendingTotalMinor))
            : m.paymentDetail,
        href: "/admin/comenzi?vedere=plata-asteptare",
      },
    );
  } else if (orders) failures.push(m.toProcess);

  if (contactNew?.ok) {
    rows.push({
      key: "contact",
      count: contactNew.value,
      tone: "neutral",
      label: m.contact,
      detail: m.contactDetail,
      href: "/admin/continut/mesaje?vedere=noi",
    });
  } else if (contactNew) failures.push(m.contact);

  if (reviewsPending?.ok) {
    rows.push({
      key: "reviews",
      count: reviewsPending.value,
      tone: "neutral",
      label: m.reviews,
      detail: m.reviewsDetail,
      href: "/admin/marketing/recenzii",
    });
  } else if (reviewsPending) failures.push(m.reviews);

  if (lateShipments?.ok) {
    rows.push({
      key: "late",
      count: lateShipments.value,
      tone: "warning",
      label: reports.cards.lateShipments,
      detail: m.lateDetail,
      href: "/admin/rapoarte/colete-intarziate",
      indicator: true,
    });
  } else if (lateShipments) failures.push(reports.cards.lateShipments);

  if (rows.length === 0 && failures.length === 0) return null;
  return (
    <section
      aria-labelledby="todo-heading"
      data-todo
      className={cn("flex min-w-0 flex-col gap-3 rounded-card bg-surface-subtle p-4", className)}
    >
      <h2 id="todo-heading" className="text-section">
        {m.heading}
      </h2>
      <ul className="flex flex-col gap-2 max-md:gap-0 max-md:divide-y max-md:divide-line-subtle">
        {rows.map((row) => (
          <li key={row.key}>
            <Link
              href={row.href}
              data-todo-row={row.key}
              {...(row.indicator ? { "data-indicator": true } : {})}
              className="flex min-h-14 items-center gap-3 rounded-lg bg-surface-page p-2 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand max-md:rounded-none"
            >
              <span
                data-count
                className={cn(
                  "flex size-11 shrink-0 items-center justify-center rounded-lg text-section tabular-nums",
                  TONE[row.count === 0 ? "neutral" : row.tone],
                )}
              >
                {row.count.toLocaleString(locale)}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="text-body font-semibold">{row.label}</span>
                <span className="text-label text-ink-secondary">{row.detail}</span>
              </span>
              <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-ink-secondary" />
            </Link>
          </li>
        ))}
      </ul>
      {failures.map((label) => (
        <p key={label} role="status" className="text-body">
          {m.unavailable(label)}
        </p>
      ))}
    </section>
  );
}
