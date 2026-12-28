"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { Badge, Button, buttonVariants, cn } from "@ecom/ui";
import type { NextOrderAction, OrderStage } from "@ecom/core";
import { processOrder } from "@/app/(admin)/admin/comenzi/actions";
import { BULK_LIMIT } from "@/lib/order-bulk";
import type { OrderTone } from "@/lib/order-tones";
import { formatMoney } from "@/lib/money-input";
import { getMessages } from "@/messages";
import { BulkBar, BulkDialog, hasBulk, type BulkCaps, type BulkKind } from "./bulk-actions";
import { MarkPaidDialog } from "./order-actions";

const t = getMessages().admin.orders;

export interface BoardCardDto {
  id: string;
  number: string;
  /** `null` fără drept la date personale. */
  customer: string | null;
  summary: string | null;
  totalText: string;
  pills: { label: string; tone: OrderTone }[];
  metaText: string;
  action: NextOrderAction | null;
  pickupAndCollect: boolean;
  payableMinor: number;
}

export interface BoardColumnDto {
  stage: OrderStage;
  total: number;
  cards: BoardCardDto[];
  moreHref: string;
}

const COLUMN_TONE: Record<OrderStage, string> = {
  payment: "border-t-tone-warning-fg",
  prepare: "border-t-tone-info-fg",
  ready: "border-t-line-control",
  road: "border-t-tone-info-fg",
  delivered: "border-t-tone-success-fg",
};

/**
 * Tabla comenzilor pe etape (mini-faza `admin-panou-comenzi`): o vedere peste stările de azi. Butonul de pe fișă e pasul
 * următor permis, cu aceeași acțiune (și aceleași confirmări) ca pe pagina comenzii; ce cere alegeri (AWB, ridicare) duce la
 * secțiunea existentă. Fără tragere cu mouse-ul.
 */
export function OrdersBoard({
  columns,
  other,
  otherHref,
  caps,
  resendTemplates,
  locale,
  currency,
}: {
  columns: BoardColumnDto[];
  /** Comenzi fără coloană (anulate, returnate …): doar numărul și legătura spre «Tabel». */
  other: number;
  otherHref: string;
  caps: BulkCaps;
  resendTemplates: readonly { key: string; label: string }[];
  locale: string;
  currency: string;
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<string[]>([]);
  const [bulk, setBulk] = useState<BulkKind | null>(null);
  const [paying, setPaying] = useState<BoardCardDto | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const cards = columns.flatMap((column) => column.cards);
  const selectable = hasBulk(caps);

  const key = cards.map((card) => card.id).join(",");
  useEffect(() => {
    // o fișă care a plecat de pe tablă (alt filtru, altă stare) nu rămâne selectată
    setSelected((current) => current.filter((id) => key.split(",").includes(id)));
  }, [key]);

  const toggle = (id: string) =>
    setSelected((current) =>
      current.includes(id)
        ? current.filter((value) => value !== id)
        : current.length >= BULK_LIMIT
          ? current
          : [...current, id],
    );

  const process = (card: BoardCardDto) =>
    start(async () => {
      setProblem(null);
      setMessage(null);
      const result = await processOrder({ orderId: card.id });
      if (result.ok) setMessage(`${card.number}: ${t.actions.processingDone}`);
      else {
        setProblem(
          `${card.number}: ${result.code === "notConfirmed" ? t.actions.processingInvalid : t.actions.failed}`,
        );
      }
      router.refresh();
    });

  const action = (card: BoardCardDto) => {
    if (!card.action) return null;
    const label =
      card.action === "markPaid"
        ? t.actions.markPaid
        : card.action === "process"
          ? t.actions.processing
          : card.action === "ship"
            ? t.board.ship
            : card.pickupAndCollect
              ? t.board.pickupAndCollect
              : t.board.pickup;
    const name = t.board.actionFor(label, card.number);
    if (card.action === "ship" || card.action === "pickup") {
      return (
        <Link
          href={`/admin/comenzi/${card.id}#shipping`}
          aria-label={name}
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-full")}
        >
          {label}
        </Link>
      );
    }
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="w-full"
        aria-label={name}
        disabled={pending}
        onClick={() => (card.action === "markPaid" ? setPaying(card) : process(card))}
      >
        {label}
      </Button>
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <p role="status" aria-live="polite" className="sr-only">
        {message}
      </p>
      {problem && (
        <p
          role="alert"
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {problem}
        </p>
      )}
      <div
        role="region"
        aria-label={t.board.label}
        className="grid items-start gap-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5"
      >
        {columns.map((column) => {
          const title = t.stages[column.stage] ?? column.stage;
          const more = column.total - column.cards.length;
          return (
            <section
              key={column.stage}
              aria-label={t.board.column(title, column.total)}
              data-board-column={column.stage}
              className={cn(
                "flex min-w-0 flex-col gap-2 rounded-lg border-t-4 bg-surface-subtle p-2",
                COLUMN_TONE[column.stage],
              )}
            >
              <div className="flex items-center justify-between gap-2 px-1">
                <h2 className="text-body font-semibold">{title}</h2>
                <span className="text-section tabular-nums" data-board-count>
                  {column.total}
                </span>
              </div>
              {column.cards.length === 0 && (
                <p className="px-1 pb-2 text-label text-ink-secondary">{t.board.emptyColumn}</p>
              )}
              <ul className="flex flex-col gap-2">
                {column.cards.map((card) => {
                  const checked = selected.includes(card.id);
                  return (
                    <li
                      key={card.id}
                      data-order-card={card.number}
                      className={cn(
                        "flex flex-col gap-1.5 rounded-lg border bg-surface-page p-3",
                        checked ? "border-brand" : "border-line-subtle",
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/admin/comenzi/${card.id}`}
                          className="min-w-0 break-all text-body font-semibold text-link underline-offset-2 hover:underline"
                        >
                          {card.number}
                        </Link>
                        {selectable && (
                          <input
                            type="checkbox"
                            className="size-4 shrink-0 accent-brand"
                            aria-label={t.bulk.selectRow(card.number)}
                            checked={checked}
                            onChange={() => toggle(card.id)}
                          />
                        )}
                      </div>
                      <p className="truncate text-body font-medium">
                        {card.customer ?? <span className="text-ink-secondary">{t.piiHidden}</span>}
                      </p>
                      {card.summary && (
                        <p className="line-clamp-2 text-label text-ink-secondary">{card.summary}</p>
                      )}
                      <p className="text-section tabular-nums">{card.totalText}</p>
                      <p className="flex flex-wrap gap-1">
                        {card.pills.map((pill) => (
                          <Badge key={pill.label} variant={pill.tone} dot>
                            {pill.label}
                          </Badge>
                        ))}
                      </p>
                      <p className="text-label text-ink-secondary">{card.metaText}</p>
                      {action(card)}
                    </li>
                  );
                })}
              </ul>
              {more > 0 && (
                <Link
                  href={column.moreHref}
                  aria-label={t.board.moreLabel(more, title)}
                  className="self-center rounded-button px-3 py-2 text-body font-medium text-link hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {t.board.more(more)}
                </Link>
              )}
            </section>
          );
        })}
      </div>
      {other > 0 && (
        <p className="text-body text-ink-secondary" data-board-other>
          {t.board.otherNote(other)}{" "}
          <Link href={otherHref} className="font-medium text-link underline">
            {t.board.otherLink}
          </Link>
        </p>
      )}

      {selected.length > 0 && selectable && (
        <BulkBar
          count={selected.length}
          caps={caps}
          onPick={setBulk}
          onClear={() => setSelected([])}
          className="sticky bottom-3 z-10 border border-brand shadow-dialog"
        />
      )}
      {bulk && (
        <BulkDialog
          kind={bulk}
          ids={selected}
          rows={cards}
          templates={resendTemplates}
          onClose={() => setBulk(null)}
          onDone={() => {
            setSelected([]);
            router.refresh();
          }}
        />
      )}
      {paying && (
        <MarkPaidDialog
          orderId={paying.id}
          totalMinor={paying.payableMinor}
          money={(minor) => formatMoney(minor, currency, locale)}
          onClose={() => setPaying(null)}
          onDone={(text) => {
            setPaying(null);
            setMessage(`${paying.number}: ${text}`);
            router.refresh();
          }}
        />
      )}
    </div>
  );
}
