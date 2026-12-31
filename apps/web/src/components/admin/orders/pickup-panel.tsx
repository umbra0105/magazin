"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button, Dialog, Input, Label } from "@ecom/ui";
import {
  markPickedUpAction,
  markPickedUpAndCollectedAction,
} from "@/app/(admin)/admin/comenzi/ridicare-actions";
import { formatMoneyInput, parseMoneyInput } from "@/lib/money-input";
import { getMessages } from "@/messages";
import { UntilActive } from "@/components/until-active";

const m = getMessages().admin.orders.pickup;

export interface PickupPanelProps {
  orderId: string;
  number: string;
  /** Hotărât pe server (regulile din nucleu și permisiunea); `null` = niciun buton. */
  action: "pickup" | "pickup_and_collect" | null;
  /** Explică de ce lipsește butonul de încasare (ramburs cu ridicare, fără dreptul de a înregistra plăți). */
  needsRight: boolean;
  totalMinor: number;
  totalText: string;
  /** AAAA-LL-ZZ, ziua curentă în ora magazinului (valoarea implicită și limita superioară a datei). */
  today: string;
}

/**
 * Ridicarea personală, în secțiunea «Expediere» a comenzii: «Marchează ridicată» (card, transfer) sau, la ramburs, singura
 * acțiune «Marchează ridicată și încasată», cu suma și data într-un dialog. Regulile sunt pe server. Componenta rămâne montată
 * și după ce butonul dispare, ca mesajul de confirmare să nu se piardă la reîmprospătare.
 */
export function PickupPanel(props: PickupPanelProps) {
  const router = useRouter();
  const base = useId();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(props.today);
  const [accept, setAccept] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const parsedAmount = parseMoneyInput(amount);
  const differs = parsedAmount !== null && parsedAmount !== props.totalMinor;

  const pickUp = () => {
    setMessage(null);
    setProblem(null);
    start(async () => {
      const result = await markPickedUpAction({ orderId: props.orderId });
      if (result.ok) {
        setMessage(m.pickedUpDone);
        router.refresh();
      } else {
        setProblem(m.pickupErrors[result.code] ?? m.pickupErrors["failed"] ?? "");
      }
    });
  };

  const openDialog = () => {
    setAmount(formatMoneyInput(props.totalMinor));
    setDate(props.today);
    setAccept(false);
    setErrors({});
    setProblem(null);
    setMessage(null);
    setOpen(true);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;
    const found: Record<string, string> = {};
    if (parsedAmount === null || parsedAmount < 1) {
      found["amount"] = m.errors["ORDER_PAYMENT_AMOUNT_INVALID"] ?? "";
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > props.today) {
      found["date"] = m.errors["ORDER_PAYMENT_DATE_INVALID"] ?? "";
    }
    setErrors(found);
    const first = Object.keys(found)[0];
    if (first) {
      document.getElementById(`${base}-${first}`)?.focus();
      return;
    }
    setProblem(null);
    start(async () => {
      const result = await markPickedUpAndCollectedAction({
        orderId: props.orderId,
        amount,
        date,
        acceptDifference: differs && accept,
      });
      if (result.ok) {
        setMessage(result.already ? m.already : m.collected);
        setOpen(false);
        router.refresh();
      } else {
        setProblem(m.errors[result.code] ?? m.errors["failed"] ?? "");
      }
    });
  };

  return (
    <div className="flex flex-col gap-2" data-pickup-panel>
      {props.action === "pickup" ? (
        <>
          <p className="max-w-prose text-body text-ink-secondary">{m.markPickedUpHint}</p>
          <div>
            <Button
              type="button"
              variant="outline"
              onClick={pickUp}
              disabled={pending}
              data-pickup-button
            >
              {m.markPickedUp}
            </Button>
          </div>
        </>
      ) : null}
      {props.action === "pickup_and_collect" ? (
        <>
          <p className="max-w-prose text-body text-ink-secondary">{m.collectHint}</p>
          <div>
            <Button type="button" variant="outline" onClick={openDialog} data-pickup-collect-button>
              {m.collect}
            </Button>
          </div>
        </>
      ) : null}
      {props.needsRight ? (
        <p className="max-w-prose text-body text-ink-secondary" data-pickup-needs-right>
          {m.collectNeedsRight}
        </p>
      ) : null}
      <p role="status" aria-live="polite" className="min-h-6 text-body text-ink-secondary">
        {message}
      </p>
      {problem && !open ? (
        <p
          role="alert"
          className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
        >
          {problem}
        </p>
      ) : null}

      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title={m.dialogTitle(props.number)}
        description={m.dialogHelp}
        closeLabel={m.cancel}
        className="max-w-lg"
      >
        <form noValidate onSubmit={submit} className="flex flex-col gap-3">
          <UntilActive>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${base}-amount`}>{m.amount}</Label>
              <Input
                id={`${base}-amount`}
                inputMode="decimal"
                autoComplete="off"
                value={amount}
                aria-invalid={errors["amount"] ? true : undefined}
                aria-describedby={`${base}-total`}
                onChange={(event) => setAmount(event.target.value)}
              />
              <p id={`${base}-total`} className="text-label text-ink-secondary">
                {getMessages().admin.orders.markPaid.expected(props.totalText)}
              </p>
              {errors["amount"] ? (
                <p role="alert" className="text-label text-tone-problem-fg">
                  {errors["amount"]}
                </p>
              ) : null}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor={`${base}-date`}>{m.date}</Label>
              <Input
                id={`${base}-date`}
                placeholder={m.dateHelp}
                autoComplete="off"
                maxLength={10}
                value={date}
                aria-invalid={errors["date"] ? true : undefined}
                onChange={(event) => setDate(event.target.value)}
              />
              {errors["date"] ? (
                <p role="alert" className="text-label text-tone-problem-fg">
                  {errors["date"]}
                </p>
              ) : null}
            </div>
            {differs ? (
              <div className="flex flex-col gap-1" data-pickup-difference>
                <label className="flex min-h-11 items-center gap-2 text-body md:min-h-0">
                  <input
                    type="checkbox"
                    className="size-4 accent-brand"
                    checked={accept}
                    onChange={(event) => setAccept(event.target.checked)}
                  />
                  {m.acceptDifference}
                </label>
                <span className="text-label text-ink-secondary">{m.differenceHelp}</span>
              </div>
            ) : null}
            {problem ? (
              <p
                role="alert"
                className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
              >
                {problem}
              </p>
            ) : null}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {m.cancel}
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? m.submitting : m.submit}
              </Button>
            </div>
          </UntilActive>
        </form>
      </Dialog>
    </div>
  );
}
