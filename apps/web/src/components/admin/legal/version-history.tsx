import Link from "next/link";
import type { LegalVersionSummary } from "@ecom/core";
import { RowHeader, TBody, THead, Table, Td, Th, Tr } from "@ecom/ui";
import { getMessages } from "@/messages";
import { LegalVersionPill } from "./status";

const m = getMessages().admin.legal;

/** Istoricul versiunilor unui tip (docs/17 §4, 8d); ciorna se deschide chiar pe pagina tipului. */
export function VersionHistory({
  kind,
  versions,
  when,
}: {
  kind: string;
  versions: readonly LegalVersionSummary[];
  when: (date: Date) => string;
}) {
  if (versions.length === 0) {
    return <p className="text-body text-ink-secondary">{m.history.empty}</p>;
  }
  return (
    <Table stacked="rows" aria-label={m.history.heading}>
      <THead>
        <Tr>
          <Th>{m.history.version}</Th>
          <Th>{m.history.state}</Th>
          <Th priority="secondary">{m.history.published}</Th>
          <Th priority="tertiary">{m.history.summary}</Th>
        </Tr>
      </THead>
      <TBody>
        {versions.map((version) => (
          <Tr key={version.id} data-legal-version={version.versionNumber}>
            <RowHeader stack="title">
              {version.status === "draft" ? (
                <span className="font-medium">{m.history.versionName(version.versionNumber)}</span>
              ) : (
                <Link
                  href={`/admin/continut/pagini-legale/${kind}/${version.id}`}
                  className="rounded font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                >
                  {m.history.versionName(version.versionNumber)}
                </Link>
              )}
            </RowHeader>
            <Td stack="badge">
              <LegalVersionPill status={version.status} />
            </Td>
            <Td priority="secondary" stack="meta" className="whitespace-nowrap">
              {version.publishedAt ? when(version.publishedAt) : m.never}
            </Td>
            <Td priority="tertiary" className="break-words">
              {version.changeSummary ?? m.never}
            </Td>
          </Tr>
        ))}
      </TBody>
    </Table>
  );
}
