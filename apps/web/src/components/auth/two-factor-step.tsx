"use client";

import { useState } from "react";
import { Button, Input, Label } from "@ecom/ui";
import { authErrorMessage, authPost, type AuthResult } from "@/lib/auth-client";
import { getStoreMessages } from "@/messages/store";
import { UntilActive } from "@/components/until-active";
import { FormAlert } from "./form-alert";

const m = getStoreMessages().auth.twoFactor;

type Failure = Extract<AuthResult, { ok: false }>;

/** Textul unei erori de la pasul de cod (limitarea și rețeaua folosesc textele comune). */
export function twoFactorErrorMessage(result: Failure): string {
  switch (result.code) {
    case "INVALID_CODE":
      return m.wrongCode;
    case "INVALID_BACKUP_CODE":
      return m.wrongBackupCode;
    case "TWO_FACTOR_UNREADABLE":
      return m.unreadable;
    case "INVALID_TWO_FACTOR_COOKIE":
    case "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE":
    case "ACCOUNT_TEMPORARILY_LOCKED":
      return m.expired;
    default:
      return authErrorMessage(result, "login", getStoreMessages().auth);
  }
}

/** Al doilea pas al conectării: codul din aplicație sau un cod de rezervă, cu «ține minte dispozitivul» (nebifat). */
export function TwoFactorStep({
  onVerified,
  onBack,
}: {
  onVerified: () => Promise<void>;
  onBack: () => void;
}) {
  const [backup, setBackup] = useState(false);
  const [code, setCode] = useState("");
  const [trust, setTrust] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setError(null);
    const value = code.trim();
    if (!value) {
      setFieldError(m.required);
      document.getElementById("two-factor-code")?.focus();
      return;
    }
    setFieldError(null);
    setPending(true);
    const result = await authPost(
      backup ? "/api/auth/two-factor/verify-backup-code" : "/api/auth/two-factor/verify-totp",
      { code: backup ? value : value.replace(/\s/g, ""), trustDevice: trust },
    );
    if (result.ok) {
      await onVerified();
      return;
    }
    setPending(false);
    setCode("");
    setError(twoFactorErrorMessage(result));
  }

  return (
    <form
      method="post"
      noValidate
      onSubmit={submit}
      aria-busy={pending}
      data-two-factor-step
      className="flex flex-col gap-4"
    >
      <UntilActive>
        <h2 className="text-section">{m.title}</h2>
        {error ? <FormAlert tone="error">{error}</FormAlert> : null}
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="two-factor-code">{backup ? m.backupCode : m.code}</Label>
          <Input
            key={backup ? "backup" : "totp"}
            id="two-factor-code"
            autoFocus
            autoComplete={backup ? "off" : "one-time-code"}
            inputMode={backup ? "text" : "numeric"}
            autoCapitalize="none"
            spellCheck={false}
            maxLength={32}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            aria-invalid={fieldError ? true : undefined}
            aria-describedby="two-factor-code-help"
          />
          <p
            id="two-factor-code-help"
            className={
              fieldError ? "text-label text-tone-problem-fg" : "text-label text-ink-secondary"
            }
          >
            {fieldError ?? (backup ? m.backupHelp : m.codeHelp)}
          </p>
        </div>
        <label className="flex items-center gap-2 max-sm:min-h-11">
          <input
            type="checkbox"
            className="size-4"
            checked={trust}
            onChange={(event) => setTrust(event.target.checked)}
          />
          <span>{m.trust}</span>
        </label>
        <Button type="submit" disabled={pending}>
          {pending ? getStoreMessages().auth.common.submitting : m.submit}
        </Button>
        <div className="flex flex-col gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setBackup((current) => !current);
              setCode("");
              setError(null);
              setFieldError(null);
            }}
          >
            {backup ? m.useApp : m.useBackup}
          </Button>
          <Button type="button" variant="outline" onClick={onBack}>
            {m.back}
          </Button>
        </div>
      </UntilActive>
    </form>
  );
}
