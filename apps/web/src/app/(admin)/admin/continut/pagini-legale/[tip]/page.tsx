import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { can, sanitizeLegalHtml } from "@ecom/core";
import { isLegalKind, legalPath } from "@ecom/shared";
import { legalTitlesRo } from "@ecom/shared/legal-texts-ro";
import { Section } from "@ecom/ui";
import { CrumbLabel } from "@/components/admin/crumb-labels";
import { LegalWorkspace } from "@/components/admin/legal/legal-workspace";
import { LegalStatePills } from "@/components/admin/legal/status";
import { VersionHistory } from "@/components/admin/legal/version-history";
import { requireAdmin } from "@/lib/admin-page";
import { formatDateTime } from "@/lib/format-date";
import { getLegalService } from "@/lib/legal-admin";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.legal;

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ tip: string }>;
}): Promise<Metadata> {
  const { tip } = await params;
  return { title: isLegalKind(tip) ? legalTitlesRo[tip] : m.title };
}

/** Pagina unui tip: ciorna, revizuirea, publicarea și istoricul. Cere `legal.read`; scrierile au drepturile lor. */
export default async function LegalKindPage({ params }: { params: Promise<{ tip: string }> }) {
  const subject = await requireAdmin({ permission: "legal.read" });
  const { tip } = await params;
  if (!isLegalKind(tip)) notFound();
  const service = getLegalService();
  const [overview, history, regional] = await Promise.all([
    service.overview(subject),
    service.history(subject, tip),
    getSettings().getGroup("regional"),
  ]);
  const item = overview.find((one) => one.kind === tip);
  const draft = item?.draft ? await service.getVersion(subject, item.draft.versionId) : null;
  // «datele s-au schimbat» se judecă pe ciornă sau, fără ea, pe textul publicat
  const generated = draft?.id ?? item?.published?.versionId;
  const changed = generated ? await service.changedSinceGeneration(subject, generated) : [];
  const when = (date: Date) => formatDateTime(date, regional.locale, regional.timezone);
  const name = legalTitlesRo[tip];

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <CrumbLabel label={name} />
      <header className="flex flex-col gap-3">
        <Link
          href="/admin/continut/pagini-legale"
          className="w-fit rounded-sm text-body text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          {m.back}
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-title">{name}</h1>
          <LegalStatePills
            published={item?.published?.versionNumber ?? null}
            draft={item?.draft ? (item.draft.reviewed ? "reviewed" : "draft") : null}
          />
        </div>
        {!can(subject, "legal.write") ? (
          <p role="note" className="rounded-lg bg-surface-subtle p-3 text-body">
            {m.readOnly}
          </p>
        ) : null}
        {tip === "anpc" && can(subject, "settings.read") ? (
          <p role="note" className="rounded-lg bg-surface-subtle p-3 text-body">
            {m.anpcData}{" "}
            <Link href="/admin/setari/firma" className="text-link underline underline-offset-4">
              {m.anpcDataLink}
            </Link>
          </p>
        ) : null}
      </header>

      <LegalWorkspace
        kind={tip}
        pageName={name}
        publishedVersion={item?.published?.versionNumber ?? null}
        publicPath={item?.published ? legalPath(tip) : null}
        draft={
          draft
            ? {
                id: draft.id,
                versionNumber: draft.versionNumber,
                revision: draft.revision,
                title: draft.title,
                // re-curățat și pentru editor: nu avem încredere în ce e în bază
                content: sanitizeLegalHtml(draft.contentHtml),
                review:
                  draft.reviewedAt && draft.reviewNote
                    ? { note: draft.reviewNote, when: when(draft.reviewedAt) }
                    : null,
                notes: draft.generatorNotes,
              }
            : null
        }
        changed={changed}
        canWrite={can(subject, "legal.write")}
        canPublish={can(subject, "legal.publish")}
      />

      <Section id="legal-history" title={m.history.heading}>
        <VersionHistory kind={tip} versions={history} when={when} />
      </Section>
    </div>
  );
}
