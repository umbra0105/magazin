"use client";

import { Pencil, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  Badge,
  Button,
  EmptyState,
  RowHeader,
  TBody,
  THead,
  Table,
  Td,
  Th,
  Tr,
  buttonVariants,
} from "@ecom/ui";
import { deleteBlockPreset, renameBlockPreset } from "@/app/(admin)/admin/continut/blocuri/actions";
import { getMessages } from "@/messages";
import { ConfirmDialog } from "./confirm-dialog";
import { PresetNameDialog } from "./preset-name-dialog";

const m = getMessages().admin.content;
const p = m.presets;

export interface PresetRow {
  id: string;
  name: string;
  typeName: string;
  summary: string;
  invalid: boolean;
  author: string;
  updated: string;
}

export function PresetList({ rows, canWrite }: { rows: readonly PresetRow[]; canWrite: boolean }) {
  const router = useRouter();
  const [renaming, setRenaming] = useState<PresetRow | null>(null);
  const [deleting, setDeleting] = useState<PresetRow | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const runDelete = () => {
    const row = deleting;
    setDeleting(null);
    if (!row) return;
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await deleteBlockPreset({ id: row.id });
        if (!result.ok) return setProblem(result.message ?? m.editor.errors.generic);
        setAnnouncement(p.live.deleted(row.name));
        router.refresh();
      } catch {
        setProblem(m.editor.errors.generic);
      }
    });
  };

  return (
    <div className="flex flex-col gap-4">
      {problem ? (
        <p
          role="alert"
          data-problem
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {problem}
        </p>
      ) : null}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
      {rows.length === 0 ? (
        <EmptyState
          title={p.empty.title}
          description={p.empty.description}
          action={
            <Link href="/admin/continut/pagini" className={buttonVariants({ variant: "outline" })}>
              {p.empty.action}
            </Link>
          }
        />
      ) : (
        <Table stacked aria-label={p.listLabel}>
          <THead>
            <Tr>
              <Th>{p.columns.name}</Th>
              <Th>{p.columns.type}</Th>
              <Th priority="secondary">{p.columns.updated}</Th>
              <Th priority="tertiary">{p.columns.author}</Th>
              {canWrite ? <Th numeric>{p.columns.actions}</Th> : null}
            </Tr>
          </THead>
          <TBody>
            {rows.map((row) => (
              <Tr key={row.id} data-preset-row={row.name}>
                <RowHeader
                  stack="title"
                  className={
                    canWrite ? "group-data-[stacked]/table:@max-2xl/table:pr-24" : undefined
                  }
                >
                  <span className="block break-words font-medium">{row.name}</span>
                  <span className="block break-words text-label font-normal text-ink-secondary">
                    {row.invalid ? p.invalid : row.summary || m.editor.noSummary}
                  </span>
                </RowHeader>
                <Td>
                  <Badge>{row.typeName}</Badge>
                </Td>
                <Td priority="secondary" className="whitespace-nowrap">
                  {row.updated}
                </Td>
                <Td priority="tertiary">{row.author}</Td>
                {canWrite ? (
                  <Td stack="corner" data-cell="actions">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={pending}
                        aria-label={p.rename.action(row.name)}
                        title={p.rename.label}
                        onClick={() => setRenaming(row)}
                      >
                        <Pencil aria-hidden="true" className="size-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        disabled={pending}
                        aria-label={p.delete.action(row.name)}
                        title={p.delete.label}
                        onClick={() => setDeleting(row)}
                      >
                        <Trash2 aria-hidden="true" className="size-4" />
                      </Button>
                    </div>
                  </Td>
                ) : null}
              </Tr>
            ))}
          </TBody>
        </Table>
      )}

      {renaming ? (
        <PresetNameDialog
          title={p.rename.title}
          confirmLabel={p.rename.confirm}
          initialName={renaming.name}
          onSubmit={(name) => renameBlockPreset({ id: renaming.id, name })}
          onDone={(name) => {
            setRenaming(null);
            setProblem(null);
            setAnnouncement(p.live.renamed(name));
            router.refresh();
          }}
          onClose={() => setRenaming(null)}
        />
      ) : null}
      <ConfirmDialog
        open={deleting !== null}
        title={p.delete.title}
        text={deleting ? p.delete.text(deleting.name) : ""}
        confirmLabel={p.delete.confirm}
        cancelLabel={m.editor.cancel}
        closeLabel={m.editor.close}
        onClose={() => setDeleting(null)}
        onConfirm={runDelete}
      />
    </div>
  );
}
