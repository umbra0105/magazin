"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Dialog, Input, Label, PasswordInput } from "@ecom/ui";
import { authErrorMessage, authPost, authPostData, type AuthResult } from "@/lib/auth-client";
import { getMessages } from "@/messages";
import { twoFactorErrorMessage } from "@/components/auth/two-factor-step";
import { UntilActive } from "@/components/until-active";
import { BackupCodes, Problem, TwoFactorSetup } from "./two-factor-setup";

const m = getMessages().admin.twoFactor;
const auth = getMessages().auth;

type Failure = Extract<AuthResult, { ok: false }>;

const messageFor = (result: Failure): string =>
  result.code === "INVALID_PASSWORD" ? m.errors.password : twoFactorErrorMessage(result);

/** «Contul meu» de administrare: 2FA (configurare sau coduri și dezactivare) și închiderea tuturor sesiunilor. */
export function TwoFactorManage({ enabled, required }: { enabled: boolean; required: boolean }) {
  const router = useRouter();
  const [status, setStatus] = useState("");
  // 2FA e activă de la codul corect, înainte ca pagina să se reîncarce (se așteaptă să fie păstrate codurile)
  const [activated, setActivated] = useState(false);
  const active = enabled || activated;

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-4" aria-labelledby="two-factor-heading">
        <div className="flex flex-wrap items-center gap-2">
          <h2 id="two-factor-heading" className="text-section">
            {m.heading}
          </h2>
          <Badge variant={active ? "success" : "neutral"} data-two-factor-state>
            {active ? m.onBadge : m.offBadge}
          </Badge>
        </div>
        {required ? <p className="text-body text-ink-secondary">{m.requiredNotice}</p> : null}
        <p role="status" aria-live="polite" className="text-body empty:hidden">
          {status}
        </p>
        {enabled ? (
          <>
            <RegenerateCodes />
            {required ? (
              <p className="text-body text-ink-secondary">{m.disableBlocked}</p>
            ) : (
              <Disable
                onDone={() => {
                  setStatus(m.disabled);
                  router.refresh();
                }}
              />
            )}
          </>
        ) : (
          <TwoFactorSetup
            onActivated={() => setActivated(true)}
            onDone={() => {
              setStatus("");
              router.refresh();
            }}
          />
        )}
      </section>
      <CloseSessions />
    </div>
  );
}

function PasswordField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{m.password}</Label>
      <PasswordInput
        id={id}
        autoComplete="current-password"
        showLabel={auth.common.showPassword}
        hideLabel={auth.common.hidePassword}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

function RegenerateCodes() {
  const [password, setPassword] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setProblem(null);
    if (!password) return setProblem(m.passwordRequired);
    setPending(true);
    const result = await authPostData<{ backupCodes: string[] }>(
      "/api/auth/two-factor/generate-backup-codes",
      { password },
    );
    setPending(false);
    if (!result.ok) return setProblem(messageFor(result));
    setPassword("");
    setCodes(result.data.backupCodes);
  }

  if (codes) return <BackupCodes codes={codes} onSaved={() => setCodes(null)} />;
  return (
    <form
      noValidate
      onSubmit={submit}
      aria-busy={pending}
      data-regenerate
      className="flex flex-col gap-3"
    >
      <UntilActive>
        <h3 className="text-body font-medium">{m.regenerateTitle}</h3>
        <p className="text-label text-ink-secondary">{m.regenerateIntro}</p>
        <Problem text={problem} />
        <PasswordField id="regenerate-password" value={password} onChange={setPassword} />
        <Button type="submit" variant="outline" disabled={pending} className="self-start">
          {pending ? m.working : m.regenerate}
        </Button>
      </UntilActive>
    </form>
  );
}

function Disable({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    setProblem(null);
    if (!password) return setProblem(m.passwordRequired);
    if (!code.trim()) return setProblem(auth.twoFactor.required);
    setPending(true);
    const value = code.trim();
    const result = await authPost("/api/auth/two-factor/disable", {
      password,
      code: /^\d[\d\s]*$/.test(value) ? value.replace(/\s/g, "") : value,
    });
    if (!result.ok) {
      setPending(false);
      setCode("");
      return setProblem(messageFor(result));
    }
    onDone();
  }

  return (
    <form
      noValidate
      onSubmit={submit}
      aria-busy={pending}
      data-disable
      className="flex flex-col gap-3"
    >
      <UntilActive>
        <h3 className="text-body font-medium">{m.disableTitle}</h3>
        <p className="text-label text-ink-secondary">{m.disableIntro}</p>
        <Problem text={problem} />
        <PasswordField id="disable-password" value={password} onChange={setPassword} />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="disable-code">{m.disableCode}</Label>
          <Input
            id="disable-code"
            autoComplete="one-time-code"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={32}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </div>
        <Button type="submit" variant="destructive" disabled={pending} className="self-start">
          {pending ? m.working : m.disable}
        </Button>
      </UntilActive>
    </form>
  );
}

function CloseSessions() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function confirm() {
    setPending(true);
    setProblem(null);
    const result = await authPost("/api/auth/revoke-sessions", {});
    if (!result.ok) {
      setPending(false);
      return setProblem(authErrorMessage(result, "login", auth));
    }
    router.replace("/autentificare");
    router.refresh();
  }

  return (
    <section className="flex flex-col gap-3" aria-labelledby="sessions-heading">
      <h2 id="sessions-heading" className="text-section">
        {m.sessionsTitle}
      </h2>
      <p className="text-body text-ink-secondary">{m.sessionsIntro}</p>
      <Button variant="outline" onClick={() => setOpen(true)} className="self-start">
        {m.sessionsClose}
      </Button>
      {open ? (
        <Dialog
          open
          onClose={() => setOpen(false)}
          title={m.sessionsConfirmTitle}
          closeLabel={m.close}
          className="max-w-lg"
        >
          <div className="flex flex-col gap-4">
            <p className="text-body">{m.sessionsIntro}</p>
            <Problem text={problem} />
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="outline" onClick={() => setOpen(false)}>
                {m.cancel}
              </Button>
              <Button variant="destructive" disabled={pending} onClick={confirm} data-confirm>
                {m.sessionsConfirm}
              </Button>
            </div>
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}
