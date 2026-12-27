import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, WithdrawalError } from "@ecom/core";
import { Button, Label, Section, Textarea } from "@ecom/ui";
import { CrumbLabel } from "@/components/admin/crumb-labels";
import { PageHeader } from "@/components/admin/page-header";
import { WithdrawalCheck } from "@/components/admin/returns/withdrawal-check";
import { requireAdmin } from "@/lib/admin-page";
import { formatDateTime } from "@/lib/format-date";
import { getSettings } from "@/lib/services";
import { getWithdrawalService } from "@/lib/withdrawal";
import { getMessages } from "@/messages";
import { markWithdrawalHandledAction } from "../actions";

const m = getMessages().admin.returns.withdrawals;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Fișa unei declarații de retragere. Citire cu `returns.view`; marcarea cu `returns.manage`. */
export default async function WithdrawalDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const subject = await requireAdmin({ permission: "returns.view" });
  const { id } = await params;
  const regional = await getSettings().getGroup("regional");
  const statement = await getWithdrawalService()
    .get(subject, id)
    .catch((error: unknown) => {
      if (error instanceof WithdrawalError) return null;
      throw error;
    });
  if (!statement) notFound();
  const when = (date: Date) => formatDateTime(date, regional.locale, regional.timezone);
  const rows = [
    [m.detail.submitted, when(statement.submittedAt)],
    [m.detail.name, statement.name || m.hidden],
    [m.detail.email, statement.email || m.hidden],
    [m.detail.orderRef, statement.orderRef],
    [m.detail.items, statement.items || m.detail.wholeOrder],
  ] as const;
  return (
    <div className="flex max-w-3xl flex-col gap-8" data-admin-withdrawal>
      <CrumbLabel label={m.detail.crumb(statement.number)} />
      <PageHeader title={m.detail.title(statement.number)} />
      <div className="flex flex-wrap items-center gap-3 text-body">
        <Link href="/admin/comenzi/retrageri" className="underline">
          {m.detail.back}
        </Link>
        <WithdrawalCheck row={statement} />
      </div>
      <Section id="content" title={m.detail.content}>
        <dl className="flex flex-col gap-3 text-body">
          {rows.map(([label, value]) => (
            <div key={label}>
              <dt className="text-ink-secondary">{label}</dt>
              <dd className="whitespace-pre-line break-words">{value}</dd>
            </div>
          ))}
        </dl>
      </Section>
      <Section id="order" title={m.detail.order}>
        {statement.orderId && statement.orderNumber ? (
          <p className="text-body">
            <Link href={`/admin/comenzi/${statement.orderId}`} className="underline">
              {m.detail.openOrder(statement.orderNumber)}
            </Link>
          </p>
        ) : (
          <p className="text-body text-ink-secondary">{m.detail.noOrder}</p>
        )}
      </Section>
      <Section id="handle" title={m.detail.handle}>
        {statement.handledAt ? (
          <div className="flex flex-col gap-2 text-body" data-withdrawal-handled>
            <p>{m.detail.handledBy(statement.handledBy ?? "", when(statement.handledAt))}</p>
            {statement.handledNote ? (
              <p className="whitespace-pre-line break-words">{statement.handledNote}</p>
            ) : null}
          </div>
        ) : can(subject, "returns.manage") ? (
          <form action={markWithdrawalHandledAction} noValidate className="flex flex-col gap-3">
            <input type="hidden" name="id" value={statement.id} />
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="withdrawal-note">{m.detail.note}</Label>
              <Textarea
                id="withdrawal-note"
                name="note"
                rows={3}
                maxLength={1000}
                aria-describedby="withdrawal-note-help"
              />
              <p id="withdrawal-note-help" className="text-body text-ink-secondary">
                {m.detail.noteHelp}
              </p>
            </div>
            <Button type="submit" className="self-start">
              {m.detail.markHandled}
            </Button>
          </form>
        ) : (
          <p className="text-body text-ink-secondary">{m.state.open}</p>
        )}
      </Section>
    </div>
  );
}
