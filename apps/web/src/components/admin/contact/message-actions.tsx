"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@ecom/ui";
import type { ContactStatus } from "@ecom/core";
import {
  deleteContactMessage,
  deleteContactMessagesFromEmail,
  setContactStatus,
} from "@/app/(admin)/admin/continut/mesaje/actions";
import { ConfirmDialog } from "@/components/admin/content/confirm-dialog";
import { getMessages } from "@/messages";

const all = getMessages().admin.contact;
const m = all.detail;
const common = getMessages().admin.content.editor;

const LIST = "/admin/continut/mesaje";

type Outcome = { ok: true } | { ok: false; message?: string };

/** Rulează o acțiune pe mesaj; primește doar identificatorul și starea, nimic din conținut. */
function useAction() {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<Outcome>, leave: boolean) => {
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) return setProblem(result.message ?? all.error);
        if (leave) router.push(LIST);
        else router.refresh();
      } catch {
        setProblem(all.error);
      }
    });
  };
  const alert = problem ? (
    <p
      role="alert"
      data-problem
      className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
    >
      {problem}
    </p>
  ) : null;
  return { run, pending, alert };
}

export function MessageActions({ id, status }: { id: string; status: ContactStatus }) {
  const { run, pending, alert } = useAction();
  const [confirming, setConfirming] = useState(false);
  const mark = (next: "read" | "resolved" | "spam") =>
    run(() => setContactStatus({ id, status: next }), false);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {status !== "resolved" ? (
          <Button type="button" disabled={pending} onClick={() => mark("resolved")}>
            {m.markResolved}
          </Button>
        ) : null}
        {status !== "read" ? (
          <Button type="button" variant="outline" disabled={pending} onClick={() => mark("read")}>
            {m.markRead}
          </Button>
        ) : null}
        {status !== "spam" ? (
          <Button type="button" variant="outline" disabled={pending} onClick={() => mark("spam")}>
            {m.markSpam}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="destructive"
          disabled={pending}
          onClick={() => setConfirming(true)}
        >
          {m.delete}
        </Button>
      </div>
      {alert}
      <ConfirmDialog
        open={confirming}
        title={m.deleteTitle}
        text={m.deleteText}
        confirmLabel={m.deleteConfirm}
        cancelLabel={common.cancel}
        closeLabel={common.close}
        onClose={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          run(() => deleteContactMessage({ id }), true);
        }}
      />
    </div>
  );
}

export function DeleteSenderMessages({ id }: { id: string }) {
  const { run, pending, alert } = useAction();
  const [confirming, setConfirming] = useState(false);
  return (
    <div className="flex flex-col items-start gap-2 border-t border-line-subtle pt-4">
      <Button
        type="button"
        variant="destructive"
        disabled={pending}
        onClick={() => setConfirming(true)}
      >
        {m.deleteAll}
      </Button>
      <p className="text-label text-ink-secondary">{m.deleteAllHelp}</p>
      {alert}
      <ConfirmDialog
        open={confirming}
        title={m.deleteAllTitle}
        text={m.deleteAllText}
        confirmLabel={m.deleteAllConfirm}
        cancelLabel={common.cancel}
        closeLabel={common.close}
        onClose={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          run(() => deleteContactMessagesFromEmail({ id }), true);
        }}
      />
    </div>
  );
}
