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
import { deleteCollection } from "@/app/(admin)/admin/produse/colectii/actions";
import { ConfirmDialog } from "@/components/admin/content/confirm-dialog";
import { PhoneList } from "@/components/admin/phone/phone-kit";
import { getMessages } from "@/messages";

const m = getMessages().admin.collections;
const common = getMessages().admin.content.editor;

const BASE = "/admin/produse/colectii";

export interface CollectionRow {
  id: string;
  name: string;
  slug: string;
  type: "manual" | "automated";
  productCount: number;
}

export function CollectionList({
  rows,
  canWrite,
}: {
  rows: readonly CollectionRow[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState<CollectionRow | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const newLink = (
    <Link href={`${BASE}/nou`} className={buttonVariants()}>
      {m.newCollection}
    </Link>
  );

  const runDelete = () => {
    const row = deleting;
    setDeleting(null);
    if (!row) return;
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await deleteCollection({ id: row.id });
        if (!result.ok) return setProblem(result.message ?? m.errors.generic);
        setAnnouncement(m.delete.done(row.name));
        router.refresh();
      } catch {
        setProblem(m.errors.generic);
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
          title={m.empty.title}
          description={m.empty.description}
          {...(canWrite && { action: newLink })}
        />
      ) : (
        <>
          {canWrite ? <div className="flex justify-end">{newLink}</div> : null}
          <PhoneList
            label={m.listLabel}
            items={rows.map((row) => ({
              id: row.id,
              title: row.name,
              value: row.productCount.toLocaleString("ro-RO"),
              subtitle: `/colectie/${row.slug}`,
              badge: <Badge>{m.types[row.type]}</Badge>,
              href: `${BASE}/${row.id}`,
              facts: [
                { label: m.columns.type, value: m.types[row.type] },
                { label: m.columns.products, value: row.productCount.toLocaleString("ro-RO") },
                { label: m.columns.address, value: `/colectie/${row.slug}` },
                ...(row.type === "automated"
                  ? [{ label: m.columns.name, value: m.automatedNote }]
                  : []),
              ],
              ...(canWrite && {
                actions: (
                  <Button
                    variant="destructive"
                    disabled={pending}
                    aria-label={m.delete.action(row.name)}
                    onClick={() => setDeleting(row)}
                  >
                    {m.delete.label}
                  </Button>
                ),
              }),
              data: { "data-phone-row": row.name },
            }))}
          />
          <div className="max-md:hidden">
            <Table stacked aria-label={m.listLabel}>
              <THead>
                <Tr>
                  <Th>{m.columns.name}</Th>
                  <Th>{m.columns.type}</Th>
                  <Th numeric>{m.columns.products}</Th>
                  <Th priority="secondary">{m.columns.address}</Th>
                  <Th numeric>{m.columns.actions}</Th>
                </Tr>
              </THead>
              <TBody>
                {rows.map((row) => (
                  <Tr key={row.id} data-collection-row={row.name}>
                    <RowHeader
                      stack="title"
                      className="group-data-[stacked]/table:@max-2xl/table:pr-24"
                    >
                      <Link
                        href={`${BASE}/${row.id}`}
                        className="block break-words rounded font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      >
                        {row.name}
                      </Link>
                      {row.type === "automated" ? (
                        <span className="block text-label font-normal text-ink-secondary">
                          {m.automatedNote}
                        </span>
                      ) : null}
                    </RowHeader>
                    <Td>
                      <Badge>{m.types[row.type]}</Badge>
                    </Td>
                    <Td numeric className="whitespace-nowrap">
                      {row.productCount.toLocaleString("ro-RO")}
                    </Td>
                    <Td priority="secondary" className="max-w-60">
                      <span className="block truncate" title={`/colectie/${row.slug}`}>
                        /colectie/{row.slug}
                      </span>
                    </Td>
                    <Td stack="corner" data-cell="actions">
                      <div className="flex justify-end gap-1">
                        <Link
                          href={`${BASE}/${row.id}`}
                          className={buttonVariants({ variant: "ghost", size: "icon" })}
                          aria-label={m.edit.action(row.name)}
                          title={m.edit.label}
                        >
                          <Pencil aria-hidden="true" className="size-4" />
                        </Link>
                        {canWrite ? (
                          <Button
                            variant="ghost"
                            size="icon"
                            disabled={pending}
                            aria-label={m.delete.action(row.name)}
                            title={m.delete.label}
                            onClick={() => setDeleting(row)}
                          >
                            <Trash2 aria-hidden="true" className="size-4" />
                          </Button>
                        ) : null}
                      </div>
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </div>
        </>
      )}
      <ConfirmDialog
        open={deleting !== null}
        title={m.delete.title}
        text={deleting ? m.delete.text(deleting.name) : ""}
        confirmLabel={m.delete.confirm}
        cancelLabel={common.cancel}
        closeLabel={common.close}
        onClose={() => setDeleting(null)}
        onConfirm={runDelete}
      />
    </div>
  );
}
