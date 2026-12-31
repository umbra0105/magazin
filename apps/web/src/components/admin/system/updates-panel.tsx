"use client";

import { useState, useTransition } from "react";
import { Badge, Button, Section, Table, TableCaption, TBody, Td, Th, THead, Tr } from "@ecom/ui";
import type { ChangelogEntry, IntegrityResult } from "@ecom/core";
import { checkIntegrityAction } from "@/app/(admin)/admin/sistem/actions";
import { getMessages } from "@/messages";

const m = getMessages().admin.system.updates;

export interface UpdatesView {
  codeVersion: string;
  databaseVersion: string;
  databaseNewer: boolean;
  available: { version: string; checkedAt: string; notes: string } | null;
  history: readonly {
    at: string;
    from: string;
    to: string;
    result: "success" | "rolled_back" | "failed" | "refused";
    note: string;
  }[];
  integrity: IntegrityResult | null;
  changelog: readonly ChangelogEntry[];
}

const RESULT_TONE = {
  success: "success",
  rolled_back: "warning",
  failed: "danger",
  refused: "neutral",
} as const;
function FileList({ label, files }: { label: string; files: readonly string[] }) {
  if (files.length === 0) return null;
  return (
    <div>
      <h3 className="text-label font-semibold">
        {label} ({files.length})
      </h3>
      <ul className="mt-1 list-disc pl-5 text-body">
        {files.map((file) => (
          <li key={file} className="break-all">
            {file}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Versiunea, jurnalul de modificări, istoricul și integritatea. Singura acțiune e «Verifică acum» (doar avertisment). */
export function UpdatesPanel({ view, timeZone }: { view: UpdatesView; timeZone: string }) {
  // în fusul magazinului (`regional.timezone`), la fel pe server și în browser (altfel pică hidratarea)
  const date = (iso: string) => new Date(iso).toLocaleString("ro-RO", { timeZone });
  const [integrity, setIntegrity] = useState<IntegrityResult | null>(view.integrity);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const check = () =>
    start(async () => {
      setMessage(null);
      try {
        const result = await checkIntegrityAction({});
        setIntegrity(result.result);
      } catch {
        setMessage(m.integrity.failed);
      }
    });

  const statusText = integrity ? m.integrity.status[integrity.status] : m.integrity.status.never;
  const statusKey = integrity ? integrity.status : "never";
  const statusTone = !integrity ? "neutral" : integrity.status === "ok" ? "success" : "warning";

  return (
    <div className="flex max-w-4xl flex-col gap-8">
      <Section id="upd-version" title={m.version.heading}>
        <dl className="grid gap-x-8 gap-y-2 text-body sm:grid-cols-[max-content_1fr]">
          <dt className="text-ink-secondary">{m.version.installed}</dt>
          <dd data-installed-version>{view.codeVersion}</dd>
          <dt className="text-ink-secondary">{m.version.database}</dt>
          <dd>{view.databaseVersion || m.version.unaligned}</dd>
          <dt className="text-ink-secondary">{m.version.available}</dt>
          <dd>
            {view.available ? (
              <>
                {view.available.version} ({m.version.availableAt(date(view.available.checkedAt))})
                {view.available.notes ? (
                  <span className="block text-ink-secondary">{view.available.notes}</span>
                ) : null}
              </>
            ) : (
              m.version.noneAvailable
            )}
          </dd>
        </dl>
        {view.databaseNewer ? (
          <p
            role="note"
            className="rounded-lg bg-surface-subtle p-3 text-body"
            data-version-mismatch
          >
            {m.version.mismatch}
          </p>
        ) : null}
      </Section>

      <Section id="upd-changelog" title={m.changelog.heading}>
        {view.changelog.length === 0 ? (
          <p className="text-body text-ink-secondary">{m.changelog.none}</p>
        ) : (
          <div className="flex flex-col gap-4">
            {view.changelog.map((entry) => (
              <article key={entry.version}>
                <h3 className="text-label font-semibold">
                  {m.changelog.entry(entry.version, entry.date)}
                </h3>
                <pre className="mt-1 whitespace-pre-wrap text-body">{entry.body}</pre>
              </article>
            ))}
          </div>
        )}
      </Section>

      <Section id="upd-history" title={m.history.heading}>
        {view.history.length === 0 ? (
          <p className="text-body text-ink-secondary">{m.history.none}</p>
        ) : (
          <Table>
            <TableCaption>{m.history.heading}</TableCaption>
            <THead>
              <Tr>
                <Th>{m.history.columns.at}</Th>
                <Th>{m.history.columns.from}</Th>
                <Th>{m.history.columns.to}</Th>
                <Th>{m.history.columns.result}</Th>
                <Th priority="secondary">{m.history.columns.note}</Th>
              </Tr>
            </THead>
            <TBody>
              {view.history.map((entry, index) => (
                <Tr key={`${entry.at}-${index}`}>
                  <Td className="whitespace-nowrap">{date(entry.at)}</Td>
                  <Td>{entry.from}</Td>
                  <Td>{entry.to}</Td>
                  <Td>
                    <Badge variant={RESULT_TONE[entry.result]}>
                      {m.history.results[entry.result]}
                    </Badge>
                  </Td>
                  <Td priority="secondary">{entry.note}</Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        )}
      </Section>

      <Section id="upd-integrity" title={m.integrity.heading} description={m.integrity.description}>
        <p
          className="flex flex-wrap items-center gap-2 text-body"
          role="status"
          data-integrity-status
        >
          <Badge variant={statusTone} dot>
            {statusText}
          </Badge>
          {integrity ? (
            <span className="text-ink-secondary">
              {m.integrity.checkedAt(date(integrity.checkedAt))}
              {integrity.total > 0 ? `; ${m.integrity.total(integrity.total)}` : ""}
            </span>
          ) : null}
        </p>
        <p className="text-body text-ink-secondary" data-integrity-explain>
          {m.integrity.explain[statusKey]}
        </p>
        {integrity ? (
          <div className="flex flex-col gap-3" data-integrity-files>
            <FileList label={m.integrity.modified} files={integrity.modified} />
            <FileList label={m.integrity.missing} files={integrity.missing} />
            <FileList label={m.integrity.added} files={integrity.added} />
            {integrity.truncated ? (
              <p className="text-ink-secondary">{m.integrity.truncated}</p>
            ) : null}
          </div>
        ) : null}
        <Button className="self-start" variant="outline" disabled={pending} onClick={check}>
          {pending ? m.integrity.checking : m.integrity.check}
        </Button>
        <p role="status" className="min-h-5 text-body text-ink-secondary">
          {message ?? ""}
        </p>
      </Section>
    </div>
  );
}
