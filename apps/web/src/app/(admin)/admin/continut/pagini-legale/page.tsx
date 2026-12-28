import type { Metadata } from "next";
import Link from "next/link";
import { can } from "@ecom/core";
import { legalPath } from "@ecom/shared";
import { legalTitlesRo } from "@ecom/shared/legal-texts-ro";
import { RowHeader, TBody, THead, Table, Td, Th, Tr } from "@ecom/ui";
import { LegalStatePills } from "@/components/admin/legal/status";
import { PageHeader } from "@/components/admin/page-header";
import { requireAdmin } from "@/lib/admin-page";
import { formatDateTime } from "@/lib/format-date";
import { getLegalService } from "@/lib/legal-admin";
import { getSettings } from "@/lib/services";
import { getMessages } from "@/messages";

const m = getMessages().admin.legal;

export const metadata: Metadata = { title: m.title };
export const dynamic = "force-dynamic";

/** Cele șase pagini legale, cu starea fiecăreia. Cere `legal.read`; paginile sunt fixe, deci fără acțiuni aici. */
export default async function LegalPagesAdmin() {
  const subject = await requireAdmin({ permission: "legal.read" });
  const [overview, regional] = await Promise.all([
    getLegalService().overview(subject),
    getSettings().getGroup("regional"),
  ]);
  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <PageHeader
        title={m.title}
        count={overview.length}
        description={m.description}
        notes={can(subject, "legal.write") ? [] : [m.readOnly]}
      />
      <Table stacked="rows" aria-label={m.title}>
        <THead>
          <Tr>
            <Th>{m.columns.page}</Th>
            <Th>{m.columns.state}</Th>
            <Th priority="secondary">{m.columns.published}</Th>
          </Tr>
        </THead>
        <TBody>
          {overview.map((item) => (
            <Tr key={item.kind} data-legal-row={item.kind}>
              <RowHeader stack="title">
                <Link
                  href={`/admin/continut/pagini-legale/${item.kind}`}
                  className="block break-words rounded font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {legalTitlesRo[item.kind]}
                </Link>
                <span className="block break-all text-label font-normal text-ink-secondary max-md:hidden">
                  {legalPath(item.kind)}
                </span>
              </RowHeader>
              <Td stack="badge">
                <LegalStatePills
                  published={item.published?.versionNumber ?? null}
                  draft={item.draft ? (item.draft.reviewed ? "reviewed" : "draft") : null}
                />
              </Td>
              <Td priority="secondary" stack="meta" className="whitespace-nowrap">
                {item.published
                  ? formatDateTime(item.published.publishedAt, regional.locale, regional.timezone)
                  : m.never}
              </Td>
            </Tr>
          ))}
        </TBody>
      </Table>
    </div>
  );
}
