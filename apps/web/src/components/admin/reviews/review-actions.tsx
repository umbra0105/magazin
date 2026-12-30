"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  REVIEW_REJECTION_REASONS,
  REVIEW_REPLY_MAX,
  type ReviewStatus,
} from "@ecom/shared/review-constants";
import { Button, Dialog, Label, Select, Textarea } from "@ecom/ui";
import {
  approveReview,
  deleteReview,
  deleteReviewReply,
  rejectReview,
  replyToReview,
} from "@/app/(admin)/admin/marketing/recenzii/actions";
import { ConfirmDialog } from "@/components/admin/content/confirm-dialog";
import { UntilActive } from "@/components/until-active";
import { getMessages } from "@/messages";

const m = getMessages().admin.reviews;
const reasons = getMessages().reviews.reasons;
const LIST = "/admin/marketing/recenzii";

type Outcome = { ok: true } | { ok: false; code?: string; message?: string };

/** Rulează o acțiune pe recenzie; primește doar identificatorul și starea, niciodată textul recenziei. */
function useAction() {
  const router = useRouter();
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const run = (action: () => Promise<Outcome>, leave = false) => {
    setProblem(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) {
          return setProblem((result.code && m.errors[result.code]) || m.errors["generic"] || "");
        }
        if (leave) router.push(LIST);
        else router.refresh();
      } catch {
        setProblem(m.errors["generic"] ?? "");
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

/** Decizia: «Aprobă» (singurul buton principal), «Respinge…» / «Retrage publicarea…» (cu motiv din lista fixă) și ștergerea. */
export function ReviewActions({ id, status }: { id: string; status: ReviewStatus }) {
  const { run, pending, alert } = useAction();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonMissing, setReasonMissing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const withdraw = status === "approved";

  const closeReject = () => {
    setRejecting(false);
    setReason("");
    setReasonMissing(false);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {status !== "approved" ? (
          <Button
            type="button"
            disabled={pending}
            onClick={() => run(() => approveReview({ id }))}
            data-approve
          >
            {m.actions.approve}
          </Button>
        ) : null}
        {status !== "rejected" ? (
          <Button
            type="button"
            variant="outline"
            disabled={pending}
            onClick={() => setRejecting(true)}
            data-reject
          >
            {withdraw ? m.actions.withdraw : m.actions.reject}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="destructive"
          disabled={pending}
          onClick={() => setConfirmingDelete(true)}
        >
          {m.actions.delete}
        </Button>
      </div>
      {alert}
      <Dialog
        open={rejecting}
        onClose={closeReject}
        title={withdraw ? m.actions.withdrawTitle : m.actions.reasonTitle}
        closeLabel={m.actions.close}
        className="max-w-lg"
      >
        <form
          noValidate
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (!reason) return setReasonMissing(true);
            closeReject();
            run(() => rejectReview({ id, reason }));
          }}
        >
          <UntilActive>
            <div className="flex flex-col gap-1">
              <Label htmlFor="review-reason">{m.actions.reasonLabel}</Label>
              <Select
                id="review-reason"
                value={reason}
                aria-invalid={reasonMissing}
                aria-describedby="review-reason-help"
                onChange={(event) => {
                  setReason(event.target.value);
                  setReasonMissing(false);
                }}
              >
                <option value="">{m.actions.reasonPlaceholder}</option>
                {REVIEW_REJECTION_REASONS.map((code) => (
                  <option key={code} value={code}>
                    {reasons[code]}
                  </option>
                ))}
              </Select>
              <p id="review-reason-help" className="text-label text-ink-secondary">
                {m.actions.reasonHelp}
              </p>
              {reasonMissing ? (
                <p role="alert" className="text-label text-tone-problem-fg">
                  {m.errors["REVIEW_REASON_REQUIRED"]}
                </p>
              ) : null}
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={closeReject}>
                {m.actions.cancel}
              </Button>
              <Button type="submit" variant="destructive" data-confirm>
                {withdraw ? m.actions.withdrawConfirm : m.actions.rejectConfirm}
              </Button>
            </div>
          </UntilActive>
        </form>
      </Dialog>
      <ConfirmDialog
        open={confirmingDelete}
        title={m.actions.deleteTitle}
        text={m.actions.deleteText}
        confirmLabel={m.actions.deleteConfirm}
        cancelLabel={m.actions.cancel}
        closeLabel={m.actions.close}
        onClose={() => setConfirmingDelete(false)}
        onConfirm={() => {
          setConfirmingDelete(false);
          run(() => deleteReview({ id }), true);
        }}
      />
    </div>
  );
}

/** Răspunsul public al magazinului (text simplu, cu numărătoare de caractere); doar la o recenzie aprobată. */
export function ReviewReply({
  id,
  current,
  canReply,
}: {
  id: string;
  current: string | null;
  canReply: boolean;
}) {
  const { run, pending, alert } = useAction();
  const [text, setText] = useState(current ?? "");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const used = Array.from(text).length;
  const hasReply = current !== null;

  if (!canReply) {
    return (
      <p className="rounded-lg bg-surface-subtle p-3 text-body">
        {hasReply ? m.detail.replyHelp : m.detail.replyOnlyApproved}
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <Label htmlFor="review-reply">{m.actions.replyLabel}</Label>
        <Textarea
          id="review-reply"
          rows={4}
          value={text}
          maxLength={REVIEW_REPLY_MAX}
          aria-describedby="review-reply-help"
          onChange={(event) => setText(event.target.value)}
        />
        <p id="review-reply-help" className="text-label text-ink-secondary">
          {m.detail.replyHelp}{" "}
          <span className="tabular-nums">{m.actions.replyCounter(used, REVIEW_REPLY_MAX)}</span>
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={pending || text.trim() === "" || text === current}
          onClick={() => run(() => replyToReview({ id, text }))}
          data-save-reply
        >
          {hasReply ? m.actions.editReply : m.actions.reply}
        </Button>
        {hasReply ? (
          <Button
            type="button"
            variant="destructive"
            disabled={pending}
            onClick={() => setConfirmingDelete(true)}
          >
            {m.actions.deleteReply}
          </Button>
        ) : null}
      </div>
      {alert}
      <ConfirmDialog
        open={confirmingDelete}
        title={m.actions.deleteReplyTitle}
        text={m.actions.deleteReplyText}
        confirmLabel={m.actions.deleteReplyConfirm}
        cancelLabel={m.actions.cancel}
        closeLabel={m.actions.close}
        onClose={() => setConfirmingDelete(false)}
        onConfirm={() => {
          setConfirmingDelete(false);
          setText("");
          run(() => deleteReviewReply({ id }));
        }}
      />
    </div>
  );
}
