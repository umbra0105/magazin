import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { isLegalKind } from "@ecom/shared";
import { legalTitlesRo } from "@ecom/shared/legal-texts-ro";
import { CrumbLabel } from "@/components/admin/crumb-labels";
import { LegalVersionPill } from "@/components/admin/legal/status";
import { RichTextView } from "@/components/rich-text/rich-text";
import { requireAdmin } from "@/lib/admin-page";
import { formatDateTime } from "@/lib/format-date";
import { getLegalService } from "@/lib/legal-admin";
import { renderLegalHtml } from "@/lib/legal-rich-text";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.legal;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** O versiune publicată sau înlocuită, doar în citire: textul exact acceptat de cine a comandat cu ea. */
export default async function LegalVersionPage({
  params,
}: {
  params: Promise<{ tip: string; id: string }>;
}) {
  const subject = await requireAdmin({ permission: "legal.read" });
  const { tip, id } = await params;
  if (!isLegalKind(tip)) notFound();
  const version = await getLegalService()
    .getVersion(subject, id)
    .catch((error: unknown) => {
      if ((error as { code?: string }).code === "LEGAL_VERSION_NOT_FOUND") notFound();
      throw error;
    });
  if (version.kind !== tip) notFound();
  if (version.status === "draft") redirect(`/admin/continut/pagini-legale/${tip}`);
  const [regional, html] = await Promise.all([
    getSettings().getGroup("regional"),
    renderLegalHtml(version.contentHtml),
  ]);
  const when = (date: Date) => formatDateTime(date, regional.locale, regional.timezone);
  const name = m.history.versionName(version.versionNumber);

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <CrumbLabel label={name} />
      <header className="flex flex-col gap-3">
        <Link
          href={`/admin/continut/pagini-legale/${tip}`}
          className="w-fit rounded-sm text-body text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {legalTitlesRo[tip]}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-title">{name}</h1>
          <LegalVersionPill status={version.status} />
        </div>
        <p role="note" className="rounded-lg bg-surface-subtle p-3 text-body">
          {m.version.readOnly}
        </p>
        <ul className="flex flex-col gap-1 text-body text-ink-secondary">
          {version.publishedAt ? <li>{m.version.publishedAt(when(version.publishedAt))}</li> : null}
          {version.reviewedAt && version.reviewNote ? (
            <li>{m.version.reviewed(version.reviewNote, when(version.reviewedAt))}</li>
          ) : null}
          {version.changeSummary ? <li>{m.version.summary(version.changeSummary)}</li> : null}
        </ul>
      </header>
      <article
        data-legal-text
        className="flex min-w-0 flex-col gap-4 break-words rounded-lg bg-surface-subtle p-4"
      >
        <h2 className="text-section">{version.title}</h2>
        <RichTextView html={html} className="rich-text" />
      </article>
    </div>
  );
}
