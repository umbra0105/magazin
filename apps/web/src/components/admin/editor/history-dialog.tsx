"use client";

import { useEffect, useState } from "react";
import type { PageRevision } from "@ecom/core";
import { Badge, Button, Dialog } from "@ecom/ui";
import { readPageHistory } from "@/app/(preview)/admin/editor-actions";
import { adminPortal } from "@/components/admin/content/admin-portal";
import { formatDateTime } from "@/lib/format-date";
import { getMessages } from "@/messages";

const m = getMessages().admin.siteEditor;

/** Variantele publicate ale paginii; alegerea uneia o aduce în ciornă (după confirmare). */
export function HistoryDialog({
  pageId,
  locale,
  timeZone,
  canWrite,
  onClose,
  onRestore,
}: {
  pageId: string;
  locale: string;
  timeZone: string;
  canWrite: boolean;
  onClose: () => void;
  onRestore: (number: number) => void;
}) {
  const [revisions, setRevisions] = useState<PageRevision[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [chosen, setChosen] = useState<PageRevision | null>(null);

  useEffect(() => {
    let active = true;
    readPageHistory({ id: pageId }).then(
      (result) => {
        if (!active) return;
        if (result.ok) setRevisions(result.revisions);
        else setProblem(result.message ?? m.generic);
      },
      () => active && setProblem(m.generic),
    );
    return () => {
      active = false;
    };
  }, [pageId]);

  const when = (revision: PageRevision) => formatDateTime(revision.publishedAt, locale, timeZone);

  return adminPortal(
    <Dialog
      open
      onClose={onClose}
      title={chosen ? m.history.loadTitle : m.history.title}
      closeLabel={m.close}
      className="max-w-lg"
    >
      {chosen ? (
        <>
          <p className="text-body">{m.history.loadText}</p>
          {chosen.missing.length > 0 ? (
            <p className="text-body">{m.history.missingBefore(chosen.missing.join(", "))}</p>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setChosen(null)}>
              {m.cancel}
            </Button>
            <Button type="button" data-confirm onClick={() => onRestore(chosen.number)}>
              {m.history.loadConfirm}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-label text-ink-secondary">{m.history.help}</p>
          {problem ? (
            <p role="alert" className="text-body text-tone-problem-fg">
              {problem}
            </p>
          ) : null}
          {revisions && revisions.length === 0 ? (
            <p className="text-body">{m.history.empty}</p>
          ) : null}
          <ul className="flex flex-col gap-2">
            {revisions?.map((revision) => (
              <li
                key={revision.number}
                data-revision={revision.number}
                className="flex flex-col gap-1 rounded-lg border border-line-subtle p-3"
              >
                <span className="flex flex-wrap items-center gap-2 text-section">
                  {m.history.entry(when(revision), revision.author)}
                  {revision.current ? <Badge variant="success">{m.history.current}</Badge> : null}
                </span>
                <span className="text-label text-ink-secondary">
                  {`${revision.title} · ${m.history.sections(revision.blockCount)}`}
                </span>
                {revision.missing.length > 0 ? (
                  <span className="text-label text-tone-warning-fg">
                    {m.history.missingBefore(revision.missing.join(", "))}
                  </span>
                ) : null}
                {canWrite ? (
                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={m.history.loadNamed(when(revision))}
                      onClick={() => setChosen(revision)}
                    >
                      {m.history.load}
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </Dialog>,
  );
}
