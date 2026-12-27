"use client";

import { useEffect, useState } from "react";
import { ContactForm } from "./contact-form";

/**
 * Formularul de contact pe o pagină din cache: jetonul de timp se cere după afișare. Până vine, formularul are deja locul
 * lui (fără salturi în pagină), dar nu se poate trimite.
 */
export function DeferredContactForm(props: {
  consentText: string;
  privacyHref: string | null;
  initialMessage?: string;
}) {
  const [token, setToken] = useState("");
  useEffect(() => {
    let live = true;
    fetch("/api/contact/token", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((body: { token?: string } | null) => {
        if (live && body?.token) setToken(body.token);
      })
      .catch(() => undefined);
    return () => {
      live = false;
    };
  }, []);
  return (
    <div data-contact-ready={token ? "" : undefined}>
      <ContactForm {...props} token={token} />
    </div>
  );
}
