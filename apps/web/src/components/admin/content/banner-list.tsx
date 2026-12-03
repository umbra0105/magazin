"use client";

import { Power, PowerOff, Trash2 } from "lucide-react";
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
import type { BannerListItem, BannerStatus } from "@ecom/core";
import { deleteBanner, setBannerActive } from "@/app/(admin)/admin/continut/bannere/actions";
import { getMessages } from "@/messages";
import { ConfirmDialog } from "./confirm-dialog";

const m = getMessages().admin.banners;
const common = getMessages().admin.content.editor;

const BASE = "/admin/continut/bannere";

export const BANNER_STATUS_VARIANT: Readonly<Record<BannerStatus, "success" | "info" | "neutral">> =
  { live: "success", scheduled: "info", expired: "neutral", off: "neutral" };

export function BannerList({
  rows,
  canWrite,
}: {
  rows: readonly BannerListItem[];
  canWrite: boolean;
}) {
  const router = useRouter();
  const [deleting, setDeleting] = useState<BannerListItem | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const newLink = (
    <Link href={`${BASE}/nou`} className={buttonVariants()}>
      {m.newBanner}
    </Link>
  );

  const run = (
    action: () => Promise<{ ok: true } | { ok: false; message?: string }>,
    done: string,
  ) => {
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) return setProblem(result.message ?? m.errors.generic);
        setAnnouncement(done);
        router.refresh();
      } catch {
        setProblem(m.errors.generic);
      }
    });
  };

  const runDelete = () => {
    const row = deleting;
    setDeleting(null);
    if (row) run(() => deleteBanner({ id: row.id }), m.live.deleted(row.name));
  };

  const toggle = (row: BannerListItem) =>
    run(
      () => setBannerActive({ id: row.id, isActive: !row.isActive }),
      row.isActive ? m.live.deactivated(row.name) : m.live.activated(row.name),
    );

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
          <Table stacked aria-label={m.listLabel}>
            <THead>
              <Tr>
                <Th>{m.columns.name}</Th>
                <Th>{m.columns.status}</Th>
                <Th>{m.columns.placement}</Th>
                <Th priority="secondary">{m.columns.interval}</Th>
                <Th priority="tertiary" numeric>
                  {m.columns.priority}
                </Th>
                {canWrite ? <Th numeric>{m.columns.actions}</Th> : null}
              </Tr>
            </THead>
            <TBody>
              {rows.map((row) => (
                <Tr key={row.id} data-banner-row={row.name}>
                  <RowHeader
                    stack="title"
                    className={
                      canWrite ? "group-data-[stacked]/table:@max-2xl/table:pr-24" : undefined
                    }
                  >
                    <Link
                      href={`${BASE}/${row.id}`}
                      aria-label={m.edit(row.name)}
                      className="block break-words rounded font-medium text-link hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand"
                    >
                      {row.name}
                    </Link>
                  </RowHeader>
                  <Td>
                    <Badge variant={BANNER_STATUS_VARIANT[row.status]} data-banner-status>
                      {m.status[row.status]}
                    </Badge>
                  </Td>
                  <Td>{m.placements[row.placement]}</Td>
                  <Td priority="secondary">{m.interval(row.startsAt, row.endsAt)}</Td>
                  <Td priority="tertiary" numeric>
                    {row.priority}
                  </Td>
                  {canWrite ? (
                    <Td stack="corner" data-cell="actions">
                      <div className="flex justify-end gap-1">
                        <Button
                          variant="ghost"
                          size="icon"
                          disabled={pending}
                          aria-label={
                            row.isActive ? m.deactivateNamed(row.name) : m.activateNamed(row.name)
                          }
                          title={row.isActive ? m.deactivate : m.activate}
                          onClick={() => toggle(row)}
                        >
                          {row.isActive ? (
                            <PowerOff aria-hidden="true" className="size-4" />
                          ) : (
                            <Power aria-hidden="true" className="size-4" />
                          )}
                        </Button>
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
                      </div>
                    </Td>
                  ) : null}
                </Tr>
              ))}
            </TBody>
          </Table>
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
