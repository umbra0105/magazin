"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, useTransition } from "react";
import { Button, Dialog, Input, Label, Textarea } from "@ecom/ui";
import {
  adjustVoucherAction,
  cancelVoucherAction,
  revealVoucherCodeAction,
  withdrawVoucherAction,
  type VoucherActionResult,
} from "@/app/(admin)/admin/clienti/vouchere/actions";
import { getMessages } from "@/messages";
import { UntilActive } from "@/components/until-active";

const m = getMessages().admin.vouchers.detail;

type Open = "adjust" | "cancel" | "withdraw" | null;

/**
 * Acțiunile de pe fișa unui voucher (Faza 15c): «Arată codul», scăderea din sold, anularea și retragerea în 14 zile, fiecare cu
 * dialog propriu și mesaje în română. Butoanele apar doar cu permisiunea și starea potrivite; serverul verifică oricum totul.
 */
export function VoucherActions(props: {
  voucherId: string;
  canReveal: boolean;
  canAdjust: boolean;
  canCancel: boolean;
  canWithdraw: boolean;
}) {
  const router = useRouter();
  const base = useId();
  const [open, setOpen] = useState<Open>(null);
  const [code, setCode] = useState<string | null>(null);
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<{ amount?: string; reason?: string }>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, start] = useTransition();
  // aceeași ajustare trimisă de două ori se aplică o singură dată
  const requestKey = useRef<string | null>(null);

  const show = (next: Open) => {
    setOpen(next);
    setAmount("");
    setReason("");
    setErrors({});
    setProblem(null);
    setStatus(null);
    requestKey.current = null;
  };

  const run = (work: () => Promise<VoucherActionResult>, done: string) =>
    start(async () => {
      try {
        const result = await work();
        if (result.ok) {
          setOpen(null);
          setStatus(done);
          router.refresh();
        } else {
          setProblem(result.message);
        }
      } catch {
        setProblem(m.failed);
      }
    });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (pending || !open) return;
    setProblem(null);
    if (open === "withdraw") {
      run(() => withdrawVoucherAction({ voucherId: props.voucherId }), m.withdrawn);
      return;
    }
    const found: { amount?: string; reason?: string } = {};
    if (open === "adjust" && !/^\d{1,7}([.,]\d{1,2})?$/.test(amount.trim())) {
      found.amount = m.adjustAmountInvalid;
    }
    if (reason.trim().length < 3) found.reason = m.reasonRequired;
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      document.getElementById(`${base}-${first}`)?.focus();
      return;
    }
    if (open === "adjust") {
      requestKey.current ??= crypto.randomUUID();
      const key = requestKey.current;
      run(
        () =>
          adjustVoucherAction({
            voucherId: props.voucherId,
            amount: amount.trim(),
            reason: reason.trim(),
            requestKey: key,
          }),
        m.adjusted,
      );
      return;
    }
    run(
      () => cancelVoucherAction({ voucherId: props.voucherId, reason: reason.trim() }),
      m.cancelled,
    );
  };

  const reveal = () =>
    start(async () => {
      setProblem(null);
      try {
        const result = await revealVoucherCodeAction({ voucherId: props.voucherId });
        if (result.ok) setCode(result.code);
        else setProblem(result.message);
      } catch {
        setProblem(m.failed);
      }
    });

  const titles = { adjust: m.adjust, cancel: m.cancel, withdraw: m.withdraw } as const;
  const helps = { adjust: m.adjustHelp, cancel: m.cancelHelp, withdraw: m.withdrawHelp } as const;

  if (!props.canReveal && !props.canAdjust && !props.canCancel && !props.canWithdraw) return null;

  return (
    <section aria-labelledby={`${base}-title`} className="flex flex-col gap-3" data-voucher-actions>
      <h2 id={`${base}-title`} className="text-section">
        {m.actions}
      </h2>
      <div className="flex flex-wrap gap-2">
        {props.canReveal && !code ? (
          <Button type="button" variant="outline" onClick={reveal} disabled={pending}>
            {m.reveal}
          </Button>
        ) : null}
        {props.canAdjust ? (
          <Button type="button" variant="outline" onClick={() => show("adjust")}>
            {m.adjust}
          </Button>
        ) : null}
        {props.canWithdraw ? (
          <Button type="button" variant="outline" onClick={() => show("withdraw")}>
            {m.withdraw}
          </Button>
        ) : null}
        {props.canCancel ? (
          <Button type="button" variant="destructive" onClick={() => show("cancel")}>
            {m.cancel}
          </Button>
        ) : null}
      </div>
      {props.canReveal && !code ? (
        <p className="text-label text-ink-secondary">{m.revealHelp}</p>
      ) : null}
      {code ? (
        <div className="flex flex-wrap items-center gap-3" role="status">
          <span className="text-label text-ink-secondary">{m.revealed}</span>
          <code className="break-all font-mono text-section" data-voucher-code>
            {code}
          </code>
          <Button type="button" variant="outline" onClick={() => setCode(null)}>
            {m.hide}
          </Button>
        </div>
      ) : null}
      <p role="status" className="text-body" data-voucher-status>
        {status}
      </p>
      {problem && open === null ? (
        <p role="alert" className="text-body text-tone-problem-fg">
          {problem}
        </p>
      ) : null}
      <Dialog
        open={open !== null}
        onClose={() => setOpen(null)}
        title={open ? titles[open] : ""}
        description={open ? helps[open] : ""}
        closeLabel={m.dialogClose}
      >
        <form noValidate onSubmit={submit} className="flex flex-col gap-4">
          <UntilActive>
            {open === "adjust" ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${base}-amount`}>{m.adjustAmount}</Label>
                <Input
                  id={`${base}-amount`}
                  autoComplete="off"
                  maxLength={12}
                  value={amount}
                  aria-invalid={errors.amount ? true : undefined}
                  aria-describedby={errors.amount ? `${base}-amount-error` : undefined}
                  onChange={(event) => {
                    requestKey.current = null;
                    setAmount(event.target.value);
                  }}
                  className="max-w-40"
                />
                {errors.amount ? (
                  <p
                    id={`${base}-amount-error`}
                    role="alert"
                    className="text-label text-tone-problem-fg"
                  >
                    {errors.amount}
                  </p>
                ) : null}
              </div>
            ) : null}
            {open === "adjust" || open === "cancel" ? (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${base}-reason`}>{m.reason}</Label>
                <Textarea
                  id={`${base}-reason`}
                  rows={2}
                  maxLength={300}
                  value={reason}
                  aria-invalid={errors.reason ? true : undefined}
                  aria-describedby={`${base}-reason-help${errors.reason ? ` ${base}-reason-error` : ""}`}
                  onChange={(event) => {
                    requestKey.current = null;
                    setReason(event.target.value);
                  }}
                />
                <p id={`${base}-reason-help`} className="text-label text-ink-secondary">
                  {m.reasonHelp}
                </p>
                {errors.reason ? (
                  <p
                    id={`${base}-reason-error`}
                    role="alert"
                    className="text-label text-tone-problem-fg"
                  >
                    {errors.reason}
                  </p>
                ) : null}
              </div>
            ) : null}
            {problem ? (
              <p role="alert" className="text-body text-tone-problem-fg" data-voucher-problem>
                {problem}
              </p>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(null)}>
                {m.close}
              </Button>
              <Button
                type="submit"
                disabled={pending}
                {...(open === "cancel" ? { variant: "destructive" as const } : {})}
              >
                {pending ? m.working : open === "withdraw" ? m.withdrawConfirm : m.submit}
              </Button>
            </div>
          </UntilActive>
        </form>
      </Dialog>
    </section>
  );
}
