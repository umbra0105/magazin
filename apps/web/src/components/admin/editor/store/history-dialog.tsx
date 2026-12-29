"use client";

import { useEffect, useState } from "react";
import type { StoreRevision } from "@ecom/core";
import { Badge, Button, Dialog } from "@ecom/ui";
import { readStoreHistory } from "@/app/(preview)/admin/editor/magazin/actions";
import { adminPortal } from "@/components/admin/content/admin-portal";
import { formatDateTime } from "@/lib/format-date";
import { getMessages } from "@/messages";

const m = getMessages().admin.storeEditor;
const editor = getMessages().admin.siteEditor;

/** Variantele publicate ale magazinului; alegerea uneia o aduce în ciornă (după confirmare). */
export function StoreHistoryDialog({
  locale,
  timeZone,
  canWrite,
  onClose,
  onRestore,
}: {
  locale: string;
  timeZone: string;
  canWrite: boolean;
  onClose: () => void;
  onRestore: (number: number) => void;
}) {
  const [revisions, setRevisions] = useState<StoreRevision[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    readStoreHistory(null).then(
      (result) => {
        if (!active) return;
        if (result.ok) setRevisions(result.revisions);
        else setProblem(result.message ?? editor.generic);
      },
      () => active && setProblem(editor.generic),
    );
    return () => {
      active = false;
    };
  }, []);

  const when = (revision: StoreRevision) => formatDateTime(revision.publishedAt, locale, timeZone);

  return adminPortal(
    <Dialog
      open
      onClose={onClose}
      title={chosen === null ? editor.history.title : editor.history.loadTitle}
      closeLabel={editor.close}
      className="max-w-lg"
    >
      {chosen === null ? (
        <>
          <p className="text-label text-ink-secondary">{m.historyHelp}</p>
          {problem ? (
            <p role="alert" className="text-body text-tone-problem-fg">
              {problem}
            </p>
          ) : null}
          {revisions && revisions.length === 0 ? (
            <p className="text-body">{editor.history.empty}</p>
          ) : null}
          <ul className="flex flex-col gap-2">
            {revisions?.map((revision, index) => (
              <li
                key={revision.number}
                data-revision={revision.number}
                className="flex flex-col gap-1 rounded-lg border border-line-subtle p-3"
              >
                <span className="flex flex-wrap items-center gap-2 text-section">
                  {editor.history.entry(when(revision), revision.authorName)}
                  {index === 0 ? <Badge variant="success">{m.historyCurrent}</Badge> : null}
                </span>
                <span className="text-label text-ink-secondary">
                  {m.historyTexts(revision.changedTexts)}
                </span>
                {canWrite ? (
                  <div>
                    <Button
                      type="button"
                      variant="outline"
                      aria-label={editor.history.loadNamed(when(revision))}
                      onClick={() => setChosen(revision.number)}
                    >
                      {editor.history.load}
                    </Button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <p className="text-body">{m.loadText}</p>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setChosen(null)}>
              {editor.cancel}
            </Button>
            <Button type="button" data-confirm onClick={() => onRestore(chosen)}>
              {editor.history.loadConfirm}
            </Button>
          </div>
        </>
      )}
    </Dialog>,
  );
}
