"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@ecom/ui";
import {
  deleteSubscriberAction,
  unsubscribeSubscriberAction,
} from "@/app/(admin)/admin/marketing/abonati/actions";
import { ConfirmDialog } from "@/components/admin/content/confirm-dialog";
import { getMessages } from "@/messages";

const m = getMessages().admin.marketing.subscribers;

type Outcome = { ok: true } | { ok: false; code?: string; message?: string };

/** «Dezabonează» și «Șterge» pe un rând al listei: primesc doar identificatorul și starea, niciodată adresa. */
export function SubscriberActions({ id, unsubscribed }: { id: string; unsubscribed: boolean }) {
  const router = useRouter();
  const [dialog, setDialog] = useState<"unsubscribe" | "delete" | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const run = (action: (input: unknown) => Promise<Outcome>) => {
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await action({ id });
        if (!result.ok) {
          setDialog(null);
          return setProblem((result.code && m.errors[result.code]) || m.errors["generic"] || "");
        }
        setDialog(null);
        router.refresh();
      } catch {
        setDialog(null);
        setProblem(m.errors["generic"] ?? "");
      }
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2">
      {unsubscribed ? null : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() => setDialog("unsubscribe")}
          data-subscriber-unsubscribe
        >
          {m.actions.unsubscribe}
        </Button>
      )}
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() => setDialog("delete")}
        data-subscriber-delete
      >
        {m.actions.delete}
      </Button>
      {problem ? (
        <p role="alert" className="w-full text-label text-tone-problem-fg">
          {problem}
        </p>
      ) : null}
      <ConfirmDialog
        open={dialog === "unsubscribe"}
        title={m.actions.unsubscribeTitle}
        text={m.actions.unsubscribeText}
        confirmLabel={m.actions.unsubscribeConfirm}
        cancelLabel={m.actions.cancel}
        closeLabel={m.actions.close}
        onClose={() => setDialog(null)}
        onConfirm={() => run(unsubscribeSubscriberAction)}
      />
      <ConfirmDialog
        open={dialog === "delete"}
        title={m.actions.deleteTitle}
        text={m.actions.deleteText}
        confirmLabel={m.actions.deleteConfirm}
        cancelLabel={m.actions.cancel}
        closeLabel={m.actions.close}
        onClose={() => setDialog(null)}
        onConfirm={() => run(deleteSubscriberAction)}
      />
    </div>
  );
}
