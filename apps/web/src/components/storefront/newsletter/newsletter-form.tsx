"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { StoreButton } from "@ecom/ui";
import { MARKETING_CONSENT_TEXT } from "@ecom/shared/marketing-constants";
import { FIELD, Field } from "@/components/storefront/checkout/fields";
import { getStoreMessages } from "@/messages/store";
import { UntilActive } from "@/components/until-active";

const m = getStoreMessages().newsletter.footer;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Formularul de înscriere din subsol (Faza 17c). Fără validare nativă: mesaj propriu, focus pe câmpul greșit. Textul acordului e
 * cel salvat la decizie (`MARKETING_CONSENT_TEXT`). Răspunsul serverului e același pentru orice adresă, deci și mesajul de
 * succes: «Dacă adresa e validă, ți-am trimis un email».
 */
export function NewsletterForm() {
  const base = useId();
  const emailId = `${base}-email`;
  const consentId = `${base}-consent`;
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | undefined>();
  const [state, setState] = useState<"idle" | "sending" | "sent" | "limited" | "failed">("idle");

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (state === "sending") return;
    const data = new FormData(event.currentTarget);
    const email = String(data.get("email") ?? "").trim();
    if (!EMAIL.test(email)) {
      setError(m.errors.email);
      window.requestAnimationFrame(() => document.getElementById(emailId)?.focus());
      return;
    }
    setError(undefined);
    setState("sending");
    try {
      const response = await fetch("/api/newsletter", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, website: String(data.get("website") ?? "") }),
      });
      if (response.ok) {
        formRef.current?.reset();
        return setState("sent");
      }
      if (response.status === 429) return setState("limited");
      setState("failed");
    } catch {
      setState("failed");
    }
  };

  return (
    <section aria-labelledby={`${base}-title`} data-newsletter-form>
      <h2 id={`${base}-title`} className="font-semibold">
        {m.title}
      </h2>
      <p className="mt-2 text-ink-secondary">{m.intro}</p>
      <form ref={formRef} noValidate onSubmit={submit} className="mt-4 flex flex-col gap-3">
        <UntilActive>
          <Field id={emailId} label={m.label} error={error}>
            {(props) => (
              <input
                {...props}
                name="email"
                type="text"
                inputMode="email"
                autoComplete="email"
                maxLength={254}
                placeholder={m.placeholder}
                className={FIELD}
                aria-describedby={[props["aria-describedby"], consentId].filter(Boolean).join(" ")}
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
          <StoreButton type="submit" disabled={state === "sending"} className="self-start">
            {state === "sending" ? m.sending : m.submit}
          </StoreButton>
          <p id={consentId} className="text-sm text-ink-secondary" data-newsletter-consent>
            {MARKETING_CONSENT_TEXT}
          </p>
          <div role="status" aria-live="polite" className="text-sm">
            {state === "sent" ? <span data-newsletter-sent>{m.sent}</span> : null}
            {state === "limited" ? <span className="text-tone-problem-fg">{m.limited}</span> : null}
            {state === "failed" ? <span className="text-tone-problem-fg">{m.failed}</span> : null}
          </div>
        </UntilActive>
      </form>
    </section>
  );
}
