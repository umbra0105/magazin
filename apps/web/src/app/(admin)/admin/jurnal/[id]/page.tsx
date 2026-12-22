import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { AuditQueryService } from "@ecom/core";
import { getDb } from "@ecom/db";
import { Badge, TBody, THead, Table, Td, Th, Tr, buttonVariants } from "@ecom/ui";
import { OutcomeBadge } from "@/components/admin/audit/outcome-badge";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.journal;

export const metadata: Metadata = { title: m.detail.title };
export const dynamic = "force-dynamic";

/** Un rând din jurnal, cu «înainte» și «după» desfăcute pe câmpuri. Valorile secrete vin deja mascate din serviciu. */
export default async function AuditEntryPage({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "audit.read" });
  const { id } = await params;
  const entry = await new AuditQueryService(getDb()).detail(subject, id);
  if (!entry) notFound();
  const regional = await getSettings().getGroup("regional");
  const when = new Intl.DateTimeFormat(regional.locale, {
    timeZone: regional.timezone,
    dateStyle: "long",
    timeStyle: "medium",
  });
  const facts: [string, React.ReactNode][] = [
    [m.columns.when, when.format(entry.createdAt)],
    [m.columns.who, entry.actorLabel ?? m.noActor],
    [m.columns.action, <code key="action">{entry.action}</code>],
    [m.columns.entity, [entry.entity, entry.entityId].filter(Boolean).join(" · ")],
    [m.columns.outcome, <OutcomeBadge key="outcome" outcome={entry.outcome} />],
    ...(entry.requestId
      ? ([[m.detail.requestId, entry.requestId]] as [string, React.ReactNode][])
      : []),
  ];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={m.detail.title} description={m.detail.hidden} />
      <Link href="/admin/jurnal" className={`${buttonVariants({ variant: "outline" })} self-start`}>
        {m.detail.back}
      </Link>
      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2" data-audit-facts>
        {facts.map(([term, value]) => (
          <div key={term} className="flex flex-col">
            <dt className="text-label text-ink-secondary">{term}</dt>
            <dd className="text-body break-all">{value}</dd>
          </div>
        ))}
      </dl>
      {entry.fields.length === 0 ? (
        <p className="text-body text-ink-secondary">{m.detail.noData}</p>
      ) : (
        <Table aria-label={m.detail.title} scrollLabel={m.detail.title} compact>
          <THead>
            <Tr>
              <Th>{m.detail.field}</Th>
              <Th>{m.detail.before}</Th>
              <Th>{m.detail.after}</Th>
            </Tr>
          </THead>
          <TBody>
            {entry.fields.map((field) => (
              <Tr key={field.field} data-audit-field={field.field}>
                <Td className="font-mono break-all">
                  {field.field}
                  {field.changed ? (
                    <span className="ml-2">
                      <Badge variant="info">{m.detail.changed}</Badge>
                    </span>
                  ) : null}
                </Td>
                <Td className="break-all whitespace-pre-wrap">{field.before ?? "—"}</Td>
                <Td className="break-all whitespace-pre-wrap">{field.after ?? "—"}</Td>
              </Tr>
            ))}
          </TBody>
        </Table>
      )}
    </div>
  );
}
