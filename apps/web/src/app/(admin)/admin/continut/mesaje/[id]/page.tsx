import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can } from "@ecom/core";
import { Badge } from "@ecom/ui";
import { DeleteSenderMessages, MessageActions } from "@/components/admin/contact/message-actions";
import { CONTACT_STATUS_VARIANT } from "@/components/admin/contact/status";
import { requireAdmin } from "@/lib/admin-page";
import { getContactService } from "@/lib/contact";
import { formatDateTime } from "@/lib/format-date";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const all = getMessages().admin.contact;
const m = all.detail;

export const metadata: Metadata = { title: all.title };
export const dynamic = "force-dynamic";

/**
 * Un mesaj de contact. Cere `contact.read`; deschiderea lasă urmă în jurnal (doar identificatorul). Conținutul se randează
 * pe server; componentele de browser primesc doar identificatorul și starea. Miga de pâine rămâne generică (fără subiect).
 */
export default async function ContactMessagePage({ params }: { params: Promise<{ id: string }> }) {
  const subject = await requireAdmin({ permission: "contact.read" });
  const { id } = await params;
  const message = await getContactService()
    .open(subject, id)
    .catch((error: unknown) => {
      if ((error as { code?: string }).code === "CONTACT_MESSAGE_NOT_FOUND") notFound();
      throw error;
    });
  const regional = await getSettings().getGroup("regional");
  const when = (date: Date) => formatDateTime(date, regional.locale, regional.timezone);
  const canWrite = can(subject, "contact.write");
  const rows: [string, React.ReactNode][] = [
    [m.name, message.name],
    [
      m.email,
      <a key="email" href={`mailto:${message.email}`} className="text-link hover:underline">
        {message.email}
      </a>,
    ],
    ...(message.phone ? ([[m.phone, message.phone]] as [string, string][]) : []),
    [m.received, when(message.createdAt)],
    [m.consent, m.consentValue(when(message.consentAt), message.consentTextVersion)],
    ...(message.resolvedAt && message.resolvedBy
      ? ([[m.resolved, m.resolvedValue(message.resolvedBy, when(message.resolvedAt))]] as [
          string,
          string,
        ][])
      : []),
  ];

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <header className="flex flex-col gap-3">
        <Link
          href="/admin/continut/mesaje"
          className="w-fit rounded text-body text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {m.back}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="min-w-0 break-words text-title">{message.subject ?? all.noSubject}</h1>
          <Badge variant={CONTACT_STATUS_VARIANT[message.status]} dot data-message-status>
            {all.status[message.status]}
          </Badge>
        </div>
      </header>
      {canWrite ? (
        <MessageActions id={message.id} status={message.status} />
      ) : (
        <p className="rounded-lg bg-surface-subtle p-3 text-body">{all.readOnly}</p>
      )}
      <dl className="grid gap-x-6 gap-y-1 text-body md:grid-cols-[auto_1fr]">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-secondary">{label}</dt>
            <dd className="mb-2 min-w-0 break-words md:mb-0">{value}</dd>
          </div>
        ))}
      </dl>
      <section
        aria-label={m.messageLabel}
        className="rounded-lg bg-surface-subtle p-4"
        data-message-text
      >
        <p className="max-w-prose whitespace-pre-wrap break-words text-body">{message.message}</p>
      </section>
      {canWrite ? <DeleteSenderMessages id={message.id} /> : null}
    </div>
  );
}
