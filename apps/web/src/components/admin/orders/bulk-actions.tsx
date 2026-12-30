"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { Badge, Button, Dialog, Input, Label, Select } from "@ecom/ui";
import {
  bulkCancelAction,
  bulkProcessAction,
  bulkResendAction,
  bulkSupplierAction,
  type BulkResult,
  type BulkRow,
} from "@/app/(admin)/admin/comenzi/lista-actions";
import { BULK_LIMIT } from "@/lib/order-bulk";
import { getMessages } from "@/messages";
import { UntilActive } from "@/components/until-active";

const t = getMessages().admin.orders;

export type BulkKind = "processing" | "cancel" | "supplierMark" | "supplierClear" | "resend";
export interface BulkCaps {
  process: boolean;
  cancel: boolean;
  supplier: boolean;
  resend: boolean;
}

export const hasBulk = (caps: BulkCaps): boolean =>
  caps.process || caps.cancel || caps.supplier || caps.resend;

/** Butoanele acțiunilor în masă, numai cele permise (serverul reverifică fiecare apel). */
export function BulkButtons({
  caps,
  onPick,
}: {
  caps: BulkCaps;
  onPick: (kind: BulkKind) => void;
}) {
  const items: [boolean, BulkKind, string][] = [
    [caps.process, "processing", t.bulk.processing],
    [caps.supplier, "supplierMark", t.bulk.markSupplier],
    [caps.supplier, "supplierClear", t.bulk.clearSupplier],
    [caps.resend, "resend", t.bulk.resendEmail],
    [caps.cancel, "cancel", t.bulk.dialogCancel],
  ];
  return (
    <>
      {items
        .filter(([allowed]) => allowed)
        .map(([, kind, label]) => (
          <Button key={kind} type="button" variant="outline" size="sm" onClick={() => onPick(kind)}>
            {label}
          </Button>
        ))}
    </>
  );
}

/** Banda acțiunilor în masă de pe calculator (tabel și tablă). */
export function BulkBar({
  count,
  caps,
  onPick,
  onClear,
  className,
}: {
  count: number;
  caps: BulkCaps;
  onPick: (kind: BulkKind) => void;
  onClear: () => void;
  className?: string;
}) {
  return (
    <div
      role="region"
      aria-label={t.bulk.selected(count)}
      data-bulk-bar
      className={`flex flex-wrap items-center gap-2 rounded-lg bg-surface-subtle p-3 ${className ?? ""}`}
    >
      <span className="text-body font-medium">{t.bulk.selected(count)}</span>
      {count >= BULK_LIMIT && <span className="text-label text-ink-secondary">{t.bulk.limit}</span>}
      <BulkButtons caps={caps} onPick={onPick} />
      <Button type="button" variant="ghost" size="sm" onClick={onClear}>
        {t.bulk.clear}
      </Button>
    </div>
  );
}

/** Dialogul unei acțiuni în masă: confirmare, apoi rezultatul pe fiecare comandă, cu motivul refuzului. */
export function BulkDialog({
  kind,
  ids,
  rows,
  templates,
  onClose,
  onDone,
}: {
  kind: Exclude<BulkKind, null>;
  ids: string[];
  rows: readonly { id: string; number: string }[];
  templates: readonly { key: string; label: string }[];
  onClose: () => void;
  onDone: () => void;
}) {
  const id = useId();
  const [reason, setReason] = useState("");
  const [name, setName] = useState("");
  const [template, setTemplate] = useState(templates[0]?.key ?? "");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<BulkRow[] | null>(null);
  const [pending, start] = useTransition();
  const number = (orderId: string) => rows.find((row) => row.id === orderId)?.number ?? orderId;

  const title =
    kind === "processing"
      ? t.bulk.processing
      : kind === "cancel"
        ? t.bulk.dialogCancel
        : kind === "supplierMark"
          ? t.bulk.markSupplier
          : kind === "supplierClear"
            ? t.bulk.clearSupplier
            : t.bulk.resendEmail;

  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (pending) return;
    if (kind === "cancel" && reason.trim().length < 3) {
      setError(t.bulk.reasonRequired);
      return document.getElementById(`${id}-reason`)?.focus();
    }
    setError(null);
    start(async () => {
      const response: BulkResult =
        kind === "processing"
          ? await bulkProcessAction({ ids })
          : kind === "cancel"
            ? await bulkCancelAction({ ids, reason })
            : kind === "supplierMark"
              ? await bulkSupplierAction({ ids, mode: "mark", name })
              : kind === "supplierClear"
                ? await bulkSupplierAction({ ids, mode: "clear", name: "" })
                : await bulkResendAction({ ids, template });
      if (!response.ok) {
        setError(response.code === "tooMany" ? t.bulk.limit : t.actions.failed);
        return;
      }
      setResult(response.rows);
      onDone();
    });
  };

  const okCount = result?.filter((row) => row.outcome !== "refused").length ?? 0;
  const refused = result?.filter((row) => row.outcome === "refused").length ?? 0;

  return (
    <Dialog
      open
      onClose={onClose}
      title={title}
      description={result ? t.bulk.done(okCount, refused) : t.bulk.dialogGeneric(title, ids.length)}
      closeLabel={t.actions.close}
      className="max-w-xl"
    >
      {result ? (
        <div className="flex flex-col gap-3" data-bulk-result>
          <ul className="flex flex-col gap-1 text-body" aria-label={t.bulk.results}>
            {result.map((row) => (
              <li key={row.orderId} className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{row.number}</span>
                <Badge
                  variant={
                    row.outcome === "ok"
                      ? "success"
                      : row.outcome === "unchanged"
                        ? "neutral"
                        : "danger"
                  }
                  dot
                >
                  {row.outcome === "ok"
                    ? t.bulk.ok
                    : row.outcome === "unchanged"
                      ? t.bulk.unchanged
                      : t.bulk.refused}
                </Badge>
                {row.reason && (
                  <span className="text-label text-ink-secondary">
                    {t.bulk.refusals[row.reason] ?? row.reason}
                  </span>
                )}
              </li>
            ))}
          </ul>
          <div className="flex justify-end">
            <Button type="button" onClick={onClose}>
              {t.actions.close}
            </Button>
          </div>
        </div>
      ) : (
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <UntilActive>
            <ul className="flex flex-wrap gap-1 text-label text-ink-secondary">
              {ids.map((orderId) => (
                <li key={orderId}>{number(orderId)}</li>
              ))}
            </ul>
            {kind === "cancel" && (
              <>
                <p className="text-body text-ink-secondary">
                  {t.bulk.dialogCancelBody(ids.length)}
                </p>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`${id}-reason`}>{t.bulk.reason}</Label>
                  <Input
                    id={`${id}-reason`}
                    maxLength={300}
                    autoComplete="off"
                    value={reason}
                    aria-invalid={error ? true : undefined}
                    onChange={(event) => setReason(event.target.value)}
                  />
                </div>
              </>
            )}
            {kind === "supplierMark" && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-name`}>{t.bulk.supplierName}</Label>
                <Input
                  id={`${id}-name`}
                  maxLength={200}
                  autoComplete="off"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </div>
            )}
            {kind === "resend" && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-template`}>{t.bulk.template}</Label>
                <Select
                  id={`${id}-template`}
                  value={template}
                  onChange={(event) => setTemplate(event.target.value)}
                >
                  {templates.map((entry) => (
                    <option key={entry.key} value={entry.key}>
                      {entry.label}
                    </option>
                  ))}
                </Select>
              </div>
            )}
            {error && (
              <p
                role="alert"
                className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
              >
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                {t.bulk.cancel}
              </Button>
              <Button
                type="submit"
                variant={kind === "cancel" ? "destructive" : "default"}
                disabled={pending}
              >
                {t.bulk.confirm}
              </Button>
            </div>
          </UntilActive>
        </form>
      )}
    </Dialog>
  );
}
