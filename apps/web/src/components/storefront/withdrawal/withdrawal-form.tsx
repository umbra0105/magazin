"use client";

import { useActionState, useEffect, useId, useRef } from "react";
import { StoreButton } from "@ecom/ui";
import { FIELD, Field, TEXTAREA } from "@/components/storefront/checkout/fields";
import type { WithdrawalState } from "@/lib/withdrawal-state";
import { getStoreMessages } from "@/messages/store";
import { withdrawalAction } from "@/app/(storefront)/retragere/actions";

const m = getStoreMessages().storefront.withdrawal;

const ORDER = ["name", "orderRef", "email", "items"] as const;
type FieldName = (typeof ORDER)[number];

/**
 * Formularul de retragere (OUG 34/2014 art. 11^1), în doi pași: datele, apoi «Confirmați retragerea». Merge și fără
 * JavaScript (acțiune de server). Fără validare nativă: mesaje proprii și focus pe primul câmp greșit.
 */
export function WithdrawalForm({
  orderRef,
  clientKey,
  storeEmail,
}: {
  orderRef: string;
  clientKey: string;
  storeEmail: string;
}) {
  const base = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const [state, action, pending] = useActionState<WithdrawalState, FormData>(withdrawalAction, {
    step: "edit",
    values: { name: "", orderRef, email: "", items: "" },
    clientKey,
    errors: {},
  });
  const id = (name: string) => `${base}-${name}`;
  const errors = state.step === "edit" ? state.errors : {};
  const message = (name: FieldName): string | undefined => {
    const code = errors[name];
    return code ? m.errors[name][code] : undefined;
  };
  const shown = useRef(state.step);

  useEffect(() => {
    if (state.step === "edit") {
      const first = ORDER.find((name) => state.errors[name]);
      if (first) document.getElementById(`${base}-${first}`)?.focus();
      else if (shown.current !== "edit") document.getElementById(`${base}-name`)?.focus();
    } else {
      heading.current?.focus();
    }
    shown.current = state.step;
  }, [state, base]);

  const { values } = state;
  const hidden = (
    <>
      <input type="hidden" name="clientKey" value={state.clientKey} />
      {state.step === "edit"
        ? null
        : ORDER.map((name) => <input key={name} type="hidden" name={name} value={values[name]} />)}
    </>
  );
  const summary = (
    <dl
      className="flex flex-col gap-3 break-words rounded-card bg-card p-5"
      data-withdrawal-summary
    >
      {(
        [
          [m.name, values.name],
          [m.orderRef, values.orderRef],
          [m.email, values.email],
          [m.items, values.items.trim() || m.wholeOrder],
        ] as const
      ).map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-ink-secondary">{label}</dt>
          <dd className="whitespace-pre-line">{value}</dd>
        </div>
      ))}
    </dl>
  );
  const title = (text: string) => (
    <h2 ref={heading} tabIndex={-1} className="heading-display text-2xl focus:outline-none">
      {text}
    </h2>
  );

  if (state.step === "done") {
    return (
      <section className="flex flex-col gap-5" data-withdrawal-done>
        {title(m.doneTitle)}
        <dl className="flex flex-col gap-3 rounded-card bg-card p-5">
          <div>
            <dt className="text-sm text-ink-secondary">{m.doneNumber}</dt>
            <dd className="font-semibold" data-withdrawal-number>
              {state.number}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-ink-secondary">{m.doneAt}</dt>
            <dd data-withdrawal-time>{state.submittedAt}</dd>
          </div>
        </dl>
        {summary}
        <p className="break-words">{m.doneEmail(values.email.trim())}</p>
      </section>
    );
  }

  if (state.step === "review") {
    const problem = state.problem;
    return (
      <form action={action} noValidate className="flex flex-col gap-5" data-withdrawal-review>
        {hidden}
        {title(m.reviewTitle)}
        <p>{m.statement}</p>
        {summary}
        {problem ? (
          <p role="alert" className="break-words text-sm text-tone-problem-fg">
            {problem === "limited" ? m.limited : m.failed}
            {storeEmail ? ` ${m.writeUs(storeEmail)}` : ""}
          </p>
        ) : null}
        <div className="flex flex-col gap-3 sm:flex-row">
          <StoreButton type="submit" name="intent" value="confirm" size="lg" disabled={pending}>
            {pending ? m.sending : m.confirm}
          </StoreButton>
          <StoreButton
            type="submit"
            name="intent"
            value="back"
            size="lg"
            variant="secondary"
            disabled={pending}
          >
            {m.back}
          </StoreButton>
        </div>
      </form>
    );
  }

  return (
    <form
      action={action}
      noValidate
      aria-label={m.formLabel}
      className="flex flex-col gap-5"
      data-withdrawal-form
    >
      {hidden}
      <Field id={id("name")} label={m.name} error={message("name")}>
        {(props) => (
          <input
            {...props}
            name="name"
            type="text"
            maxLength={120}
            autoComplete="name"
            defaultValue={values.name}
            className={FIELD}
          />
        )}
      </Field>
      <Field
        id={id("orderRef")}
        label={m.orderRef}
        help={m.orderRefHelp}
        error={message("orderRef")}
      >
        {(props) => (
          <input
            {...props}
            name="orderRef"
            type="text"
            maxLength={40}
            autoComplete="off"
            defaultValue={values.orderRef}
            className={FIELD}
          />
        )}
      </Field>
      <Field id={id("email")} label={m.email} help={m.emailHelp} error={message("email")}>
        {(props) => (
          <input
            {...props}
            name="email"
            type="text"
            inputMode="email"
            maxLength={200}
            autoComplete="email"
            defaultValue={values.email}
            className={FIELD}
          />
        )}
      </Field>
      <Field id={id("items")} label={m.items} help={m.itemsHelp} error={message("items")}>
        {(props) => (
          <textarea
            {...props}
            name="items"
            rows={4}
            maxLength={1000}
            defaultValue={values.items}
            className={TEXTAREA}
          />
        )}
      </Field>
      <StoreButton type="submit" size="lg" disabled={pending} className="sm:w-fit">
        {pending ? m.sending : m.next}
      </StoreButton>
    </form>
  );
}
