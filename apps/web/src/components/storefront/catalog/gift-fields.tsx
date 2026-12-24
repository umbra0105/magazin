"use client";

import { getStoreMessages } from "@/messages/store";

const m = getStoreMessages().storefront.catalog.product.gift;

export interface GiftDraft {
  recipientEmail: string;
  message: string;
}

export type GiftProblem = Partial<Record<keyof GiftDraft, string>>;

/** Verificarea din browser e doar comoditate; serverul validează aceleași reguli la adăugarea în coș. */
export function giftProblems(draft: GiftDraft, messageMax: number): GiftProblem {
  const found: GiftProblem = {};
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(draft.recipientEmail.trim())) {
    found.recipientEmail = m.recipientInvalid;
  }
  if (draft.message.trim().length > messageMax || /[<>]/.test(draft.message)) {
    found.message = m.messageInvalid(messageMax);
  }
  return found;
}

const INPUT =
  "h-(--sf-control-h) w-full min-w-0 rounded-full border border-line-input bg-surface-page px-5 text-(length:--control-text) text-ink " +
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 " +
  "focus-visible:ring-offset-surface-page aria-[invalid=true]:border-tone-problem-fg";

/** Destinatarul și mesajul unui voucher cadou (Faza 15c), pe pagina produsului. */
export function GiftFields(props: {
  id: string;
  value: GiftDraft;
  problems: GiftProblem;
  messageMax: number;
  onChange: (value: GiftDraft) => void;
}) {
  const { id, value, problems } = props;
  const describedBy = (name: keyof GiftDraft) =>
    [`${id}-${name}-help`, problems[name] ? `${id}-${name}-error` : null].filter(Boolean).join(" ");
  const errorFor = (name: keyof GiftDraft) =>
    problems[name] ? (
      <p id={`${id}-${name}-error`} role="alert" className="text-sm text-tone-problem-fg">
        {problems[name]}
      </p>
    ) : null;
  return (
    <fieldset className="flex min-w-0 flex-col gap-4" data-gift-fields>
      <legend className="mb-1 text-sm font-semibold">{m.title}</legend>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-recipientEmail`} className="text-sm font-medium">
          {m.recipient}
        </label>
        <input
          id={`${id}-recipientEmail`}
          name="recipientEmail"
          type="text"
          inputMode="email"
          autoComplete="off"
          maxLength={254}
          value={value.recipientEmail}
          aria-invalid={problems.recipientEmail ? true : undefined}
          aria-describedby={describedBy("recipientEmail")}
          onChange={(event) => props.onChange({ ...value, recipientEmail: event.target.value })}
          className={INPUT}
        />
        <p id={`${id}-recipientEmail-help`} className="text-sm text-ink-secondary">
          {m.recipientHelp}
        </p>
        {errorFor("recipientEmail")}
      </div>
      <div className="flex flex-col gap-1.5">
        <label htmlFor={`${id}-message`} className="text-sm font-medium">
          {m.message}
        </label>
        <textarea
          id={`${id}-message`}
          name="giftMessage"
          rows={3}
          maxLength={props.messageMax}
          value={value.message}
          aria-invalid={problems.message ? true : undefined}
          aria-describedby={describedBy("message")}
          onChange={(event) => props.onChange({ ...value, message: event.target.value })}
          className="min-h-24 w-full rounded-card border border-line-input bg-surface-page px-5 py-3 text-(length:--control-text) text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 focus-visible:ring-offset-surface-page"
        />
        <p id={`${id}-message-help`} className="text-sm text-ink-secondary">
          {m.messageHelp(props.messageMax)}
        </p>
        {errorFor("message")}
      </div>
    </fieldset>
  );
}
