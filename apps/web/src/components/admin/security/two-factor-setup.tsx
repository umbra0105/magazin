"use client";

import { useState } from "react";
import { Button, Input, Label, PasswordInput } from "@ecom/ui";
import { startTwoFactorSetup, type TwoFactorSetupStart } from "@/app/(auth)/admin/doi-pasi/actions";
import { authPost } from "@/lib/auth-client";
import { getMessages } from "@/messages";
import { twoFactorErrorMessage } from "@/components/auth/two-factor-step";
import { UntilActive } from "@/components/until-active";

const m = getMessages().admin.twoFactor;
const common = getMessages().auth.common;

type Started = Extract<TwoFactorSetupStart, { ok: true }>;

export function Problem({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p
      role="alert"
      data-problem
      className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
    >
      {text}
    </p>
  );
}

/** Codurile de rezervă, arătate o singură dată. */
export function BackupCodes({ codes, onSaved }: { codes: string[]; onSaved: () => void }) {
  return (
    <div className="flex flex-col gap-3" data-backup-codes>
      <h3 className="text-section">{m.codesTitle}</h3>
      <p className="text-body">{m.codesIntro}</p>
      <ul className="grid grid-cols-2 gap-2 rounded-lg bg-surface-subtle p-3 font-mono text-body">
        {codes.map((code) => (
          <li key={code} data-backup-code>
            {code}
          </li>
        ))}
      </ul>
      <Button type="button" onClick={onSaved}>
        {m.codesSaved}
      </Button>
    </div>
  );
}

/**
 * Configurarea 2FA în trei pași: parola → codul QR (sau cheia) și un cod corect → codurile de rezervă. 2FA pornește la
 * al doilea pas; `onDone` rulează după ce codurile au fost văzute.
 */
export function TwoFactorSetup({
  onDone,
  onActivated,
}: {
  onDone: () => void;
  onActivated?: () => void;
}) {
  const [password, setPassword] = useState("");
  const [started, setStarted] = useState<Started | null>(null);
  const [activated, setActivated] = useState(false);
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const fail = (text: string, field: string) => {
    setProblem(text);
    setPending(false);
    document.getElementById(field)?.focus();
  };

  async function start(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setProblem(null);
    if (!password) return fail(m.passwordRequired, "two-factor-password");
    setPending(true);
    try {
      const result = await startTwoFactorSetup(password);
      if (!result.ok) {
        const text = result.reason === "rate" ? common.rateLimited(null) : m.errors[result.reason];
        return fail(text, "two-factor-password");
      }
      setStarted(result);
      setPassword("");
      setPending(false);
    } catch {
      fail(m.errors.generic, "two-factor-password");
    }
  }

  async function activate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setProblem(null);
    const value = code.replace(/\s/g, "");
    if (!/^\d{6}$/.test(value)) return fail(m.codeRequired, "two-factor-activation-code");
    setPending(true);
    const result = await authPost("/api/auth/two-factor/verify-totp", { code: value });
    if (!result.ok) {
      setCode("");
      return fail(twoFactorErrorMessage(result), "two-factor-activation-code");
    }
    setActivated(true);
    setPending(false);
    onActivated?.();
  }

  if (started && activated) {
    return (
      <div className="flex flex-col gap-3">
        <p role="status" className="text-body">
          {m.otherSessions}
        </p>
        <BackupCodes codes={started.backupCodes} onSaved={onDone} />
      </div>
    );
  }

  if (started) {
    return (
      <form noValidate onSubmit={activate} aria-busy={pending} className="flex flex-col gap-4">
        <UntilActive>
          <h3 className="text-section">{m.scanTitle}</h3>
          <Problem text={problem} />
          <svg
            viewBox={`0 0 ${started.qr.size} ${started.qr.size}`}
            role="img"
            aria-label={m.qrLabel}
            shapeRendering="crispEdges"
            data-two-factor-qr
            className="size-56 self-center rounded-lg"
          >
            <rect width="100%" height="100%" fill="var(--qr-bg)" />
            <path d={started.qr.path} fill="var(--qr-fg)" />
          </svg>
          <div className="flex flex-col gap-1">
            <p className="text-label text-ink-secondary">{m.manualKey}</p>
            <code data-two-factor-key className="font-mono text-body break-words select-all">
              {started.key}
            </code>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="two-factor-activation-code">{m.code}</Label>
            <Input
              id="two-factor-activation-code"
              autoComplete="one-time-code"
              inputMode="numeric"
              maxLength={7}
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
          </div>
          <Button type="submit" disabled={pending}>
            {pending ? m.working : m.activate}
          </Button>
        </UntilActive>
      </form>
    );
  }

  return (
    <form noValidate onSubmit={start} aria-busy={pending} className="flex flex-col gap-4">
      <UntilActive>
        <p className="text-body">{m.offIntro}</p>
        <Problem text={problem} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="two-factor-password">{m.password}</Label>
          <PasswordInput
            id="two-factor-password"
            autoComplete="current-password"
            showLabel={common.showPassword}
            hideLabel={common.hidePassword}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        <Button type="submit" disabled={pending}>
          {pending ? m.working : m.start}
        </Button>
      </UntilActive>
    </form>
  );
}
