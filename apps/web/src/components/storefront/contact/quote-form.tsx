"use client";

import Link from "@/components/store-link";
import { UntilActive } from "@/components/until-active";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { isPhoneNumber } from "@ecom/shared/phone";
import { StoreButton } from "@ecom/ui";
import { FIELD, Field, TEXTAREA } from "@/components/storefront/checkout/fields";
import { getStoreMessages } from "@/messages/store";

const m = getStoreMessages().showcase.offer;
const privacyLink = getStoreMessages().storefront.contact.privacyLink;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ORDER = ["name", "phone", "email", "message", "consent"] as const;
type Name = (typeof ORDER)[number];
type Errors = Partial<Record<Name, string>>;

async function fetchToken(): Promise<string> {
  const response = await fetch("/api/contact/token", { cache: "no-store" });
  if (!response.ok) return "";
  return ((await response.json()) as { token?: string }).token ?? "";
}

/**
 * Formularul de ofertă de pe paginile din cache: jetonul de timp al formularului de contact se cere abia când formularul
 * ajunge pe ecran, deci pagina nu devine dinamică, iar apărarea contra spamului rămâne aceeași. Telefonul e obligatoriu.
 */
export function QuoteForm({
  buttonLabel,
  thanks,
  consentText,
  privacyHref,
}: {
  buttonLabel: string;
  thanks: string;
  consentText: string;
  privacyHref: string | null;
}) {
  const base = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const token = useRef<Promise<string> | null>(null);
  const [errors, setErrors] = useState<Errors>({});
  const [state, setState] = useState<"idle" | "sending" | "sent" | "limited" | "failed">("idle");

  const sentRef = useRef<HTMLParagraphElement>(null);
  // formularul dispare după trimitere: confirmarea se aduce pe ecran și primește focusul
  useEffect(() => {
    if (state !== "sent") return;
    sentRef.current?.focus({ preventScroll: true });
    sentRef.current?.scrollIntoView({ block: "center" });
  }, [state]);

  const id = (name: string) => `${base}-${name}`;
  const ticket = () => (token.current ??= fetchToken().catch(() => ""));

  useEffect(() => {
    const form = formRef.current;
    if (!form) return;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      token.current ??= fetchToken().catch(() => "");
      observer.disconnect();
    });
    observer.observe(form);
    return () => observer.disconnect();
  }, []);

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
      phone: text("phone"),
      email: text("email"),
      message: text("message"),
    };
    const found: Errors = {};
    if (!values.name) found.name = m.errors.name;
    if (!values.phone) found.phone = m.errors.phone;
    else if (!isPhoneNumber(values.phone)) found.phone = m.errors.phoneInvalid;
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
        body: JSON.stringify({
          ...values,
          form: "offer",
          subject: m.subject,
          consent: true,
          website: text("website"),
          token: await ticket(),
        }),
      });
      if (response.ok) return setState("sent");
      if (response.status === 429) return setState("limited");
      if (response.status === 400) {
        const body = (await response.json()) as { fields?: Errors };
        if (body.fields && ORDER.some((name) => body.fields?.[name])) return fail(body.fields);
      }
      setState("failed");
    } catch {
      setState("failed");
    }
  };

  if (state === "sent") {
    return (
      <p
        ref={sentRef}
        tabIndex={-1}
        role="status"
        className="rounded-card bg-surface-page p-6 text-center font-medium"
        data-quote-sent
      >
        {thanks}
      </p>
    );
  }

  const input = (
    name: "name" | "phone" | "email",
    label: string,
    max: number,
    autoComplete: string,
    inputMode?: "tel" | "email",
  ) => (
    <Field id={id(name)} label={label} error={errors[name]}>
      {(props) => (
        <input
          {...props}
          name={name}
          type="text"
          maxLength={max}
          autoComplete={autoComplete}
          {...(inputMode && { inputMode })}
          className={FIELD}
        />
      )}
    </Field>
  );

  return (
    <>
      {/* fără JavaScript formularul nu se poate trimite de aici: rămâne pagina de contact */}
      <noscript>
        <p className="text-center">
          <Link href="/contact" className="underline underline-offset-4">
            {m.formLabel}
          </Link>
        </p>
      </noscript>
      <form
        ref={formRef}
        method="post"
        noValidate
        onSubmit={submit}
        onFocus={() => void ticket()}
        aria-label={m.formLabel}
        className="flex flex-col gap-4"
        data-quote-form
      >
        <UntilActive>
          {input("name", m.name, 120, "name")}
          {input("phone", m.phone, 40, "tel", "tel")}
          {input("email", m.email, 254, "email", "email")}
          <Field id={id("message")} label={m.message} error={errors.message}>
            {(props) => (
              <textarea {...props} name="message" rows={4} maxLength={5000} className={TEXTAREA} />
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
            <label className="flex min-h-11 items-start gap-3 text-sm">
              <input
                id={id("consent")}
                name="consent"
                type="checkbox"
                aria-invalid={errors.consent ? true : undefined}
                aria-describedby={errors.consent ? `${id("consent")}-error` : undefined}
                className="mt-0.5 size-5 shrink-0 accent-brand"
              />
              <span>{consentText}</span>
            </label>
            {privacyHref ? (
              <p className="pl-8 text-sm">
                <Link
                  href={privacyHref}
                  target="_blank"
                  rel="noopener"
                  className="underline underline-offset-4"
                >
                  {privacyLink}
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
          <StoreButton type="submit" size="lg" disabled={state === "sending"} className="w-full">
            {state === "sending" ? m.sending : buttonLabel}
          </StoreButton>
        </UntilActive>
      </form>
    </>
  );
}
