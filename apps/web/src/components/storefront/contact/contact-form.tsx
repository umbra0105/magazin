"use client";

import Link from "@/components/store-link";
import { useId, useRef, useState, type FormEvent } from "react";
import { StoreButton } from "@ecom/ui";
import { FIELD, Field, TEXTAREA } from "@/components/storefront/checkout/fields";
import { UntilActive } from "@/components/until-active";
import { CONTACT_MAX, contactFieldErrors } from "@/lib/contact-errors";
import { getStoreMessages } from "@/messages/store";

const m = getStoreMessages().storefront.contact;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
type Errors = Partial<
  Record<"name" | "email" | "phone" | "subject" | "message" | "consent", string>
>;
const ORDER = ["name", "email", "phone", "subject", "message", "consent"] as const;

/**
 * Formularul de contact (Faza 16c). Fără validare nativă: mesaje proprii, focus pe primul câmp greșit. Serverul validează
 * din nou tot și hotărăște singur ce e spam; răspunsul lui nu spune.
 */
export function ContactForm({
  token,
  consentText,
  privacyHref,
  initialMessage,
}: {
  token: string;
  consentText: string;
  /** Politica de confidențialitate, doar când e publicată. */
  privacyHref: string | null;
  /** Mesajul cu care se deschide formularul (de exemplu venind de la o lucrare); vizitatorul îl poate schimba. */
  initialMessage?: string;
}) {
  const base = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<"idle" | "sending" | "sent" | "limited" | "failed">("idle");

  const id = (name: string) => `${base}-${name}`;

  const fail = (found: Errors) => {
    setErrors(found);
    setState("idle");
    const first = ORDER.find((name) => found[name]);
    if (first) window.requestAnimationFrame(() => document.getElementById(id(first))?.focus());
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (state === "sending") return;
    const data = new FormData(event.currentTarget);
    const text = (name: string) => String(data.get(name) ?? "").trim();
    const values = {
      name: text("name"),
      email: text("email"),
      phone: text("phone"),
      subject: text("subject"),
      message: text("message"),
    };
    const found: Errors = {};
    if (!values.name) found.name = m.errors.name;
    if (!EMAIL.test(values.email)) found.email = m.errors.email;
    if (!values.message) found.message = m.errors.message;
    if (data.get("consent") !== "on") found.consent = m.errors.consent;
    if (Object.keys(found).length > 0) return fail(found);
    setErrors({});
    setState("sending");
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...values, consent: true, website: text("website"), token }),
      });
      if (response.ok) return setState("sent");
      if (response.status === 429) return setState("limited");
      if (response.status === 400) {
        const body = (await response.json()) as { fields?: string[] };
        const wrong = contactFieldErrors(body.fields ?? [], values);
        if (ORDER.some((name) => wrong[name])) return fail(wrong);
      }
      setState("failed");
    } catch {
      setState("failed");
    }
  };

  if (state === "sent") {
    return (
      <p role="status" className="rounded-card bg-card p-6 font-medium" data-contact-sent>
        {m.sent}
      </p>
    );
  }

  const input = (
    name: "name" | "email" | "phone" | "subject",
    label: string,
    max: number,
    extra: { autoComplete?: string; inputMode?: "email" | "tel"; className?: string } = {},
  ) => (
    <Field
      id={id(name)}
      label={label}
      error={errors[name]}
      {...(extra.className && { className: extra.className })}
    >
      {(props) => (
        <input
          {...props}
          name={name}
          type="text"
          maxLength={max}
          autoComplete={extra.autoComplete ?? "off"}
          {...(extra.inputMode && { inputMode: extra.inputMode })}
          className={FIELD}
        />
      )}
    </Field>
  );

  return (
    <form
      ref={formRef}
      noValidate
      onSubmit={submit}
      aria-label={m.formLabel}
      className="flex flex-col gap-5"
      data-contact-form
    >
      <UntilActive>
        <div className="grid gap-5 sm:grid-cols-2">
          {input("name", m.name, CONTACT_MAX.name, { autoComplete: "name" })}
          {input("email", m.email, CONTACT_MAX.email, {
            autoComplete: "email",
            inputMode: "email",
          })}
          {input("phone", m.phone, CONTACT_MAX.phone, { autoComplete: "tel", inputMode: "tel" })}
          {input("subject", m.subject, CONTACT_MAX.subject)}
        </div>
        <Field id={id("message")} label={m.message} error={errors.message}>
          {(props) => (
            <textarea
              {...props}
              name="message"
              rows={6}
              maxLength={CONTACT_MAX.message}
              defaultValue={initialMessage}
              className={TEXTAREA}
            />
          )}
        </Field>
        {/* capcană pentru roboți: un om nu vede și nu completează câmpul */}
        <input
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          aria-hidden="true"
          className="hidden"
        />
        <div className="flex flex-col gap-1.5">
          <label className="flex items-start gap-3 text-sm">
            <input
              id={id("consent")}
              name="consent"
              type="checkbox"
              aria-invalid={errors.consent ? true : undefined}
              aria-describedby={errors.consent ? `${id("consent")}-error` : undefined}
              className="mt-0.5 size-5 shrink-0 accent-brand"
            />
            <span data-contact-consent>{consentText}</span>
          </label>
          {privacyHref ? (
            <p className="pl-8 text-sm">
              <Link
                href={privacyHref}
                target="_blank"
                rel="noopener"
                className="underline underline-offset-4"
              >
                {m.privacyLink}
              </Link>
            </p>
          ) : null}
          {errors.consent ? (
            <p id={`${id("consent")}-error`} className="text-sm text-tone-problem-fg">
              {errors.consent}
            </p>
          ) : null}
        </div>
        {state === "limited" || state === "failed" ? (
          <p role="alert" className="text-sm text-tone-problem-fg">
            {state === "limited" ? m.limited : m.failed}
          </p>
        ) : null}
        <StoreButton
          type="submit"
          size="lg"
          disabled={state === "sending" || token === ""}
          className="sm:w-fit"
        >
          {state === "sending" ? m.sending : m.send}
        </StoreButton>
      </UntilActive>
    </form>
  );
}
