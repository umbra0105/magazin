"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useState, type FormEvent } from "react";
import type { PresetKey } from "@ecom/core";
import { Button, FileInput, Input, Label } from "@ecom/ui";
import { AppearancePreview } from "@/components/admin/appearance/appearance-preview";
import { SmtpForm, type SmtpActions } from "@/components/admin/email/smtp-form";
import { getMessages } from "@/messages";
import { send, upload, type Reply } from "./send";
import type { CompanyStepValues, InstallData, StepProps } from "./types";

const m = getMessages().install;
const company = getMessages().admin.invoicing.company;

type Errors = Record<string, string>;
type DataProps = StepProps & { data: InstallData };

/** Starea comună a unui formular: erori pe câmp, mesaj general, focus pe primul câmp greșit. */
function useForm(props: StepProps) {
  const base = useId();
  const [errors, setErrors] = useState<Errors>({});
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [focus, setFocus] = useState<{ field: string; tick: number } | null>(null);

  useEffect(() => {
    if (focus) document.getElementById(`${base}-${focus.field}`)?.focus();
  }, [focus, base]);

  const fail = (found: Errors, message: string = m.errors.fix) => {
    setErrors(found);
    setProblem(message);
    const first = Object.keys(found)[0];
    if (first) setFocus((previous) => ({ field: first, tick: (previous?.tick ?? 0) + 1 }));
  };

  /** Trimite; întoarce răspunsul doar dacă a reușit, altfel arată ce s-a întâmplat. */
  const submit = async (action: string, body: unknown): Promise<Reply["data"] | null> => {
    setPending(true);
    setProblem(null);
    setErrors({});
    const got = await send(action, body);
    setPending(false);
    if (got.status === 200 && got.data.ok) return got.data;
    if (got.status === 200 && got.data.errors) fail(got.data.errors);
    else if (got.status === 401 || got.status === 409) props.onStale();
    else if (got.status === 404) window.location.reload();
    else if (got.status === 429) setProblem(m.errors.rate);
    else if (got.status === 503) setProblem(m.errors.database);
    else setProblem(m.errors.failed);
    return null;
  };

  return { base, errors, problem, pending, fail, submit };
}

type Form = ReturnType<typeof useForm>;

function Field({
  form,
  name,
  label,
  value,
  onChange,
  help,
  error,
  type = "text",
  autoComplete = "off",
}: {
  form: Form;
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  help?: string;
  /** Textul erorii, când câmpul e greșit. */
  error?: string;
  type?: "text" | "password";
  autoComplete?: string;
}) {
  const id = `${form.base}-${name}`;
  const wrong = form.errors[name] !== undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        name={name}
        type={type}
        autoComplete={autoComplete}
        value={value}
        aria-invalid={wrong ? true : undefined}
        aria-describedby={wrong ? `${id}-error` : help ? `${id}-help` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {help && !wrong && (
        <span id={`${id}-help`} className="text-label text-ink-secondary">
          {help}
        </span>
      )}
      {wrong && (
        <p id={`${id}-error`} className="text-label text-tone-problem-fg">
          {error ?? m.errors.fix}
        </p>
      )}
    </div>
  );
}

function Check({
  label,
  help,
  checked,
  onChange,
}: {
  label: string;
  help?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex flex-col gap-1">
      <label className="flex min-h-11 items-center gap-2 text-body md:min-h-0">
        <input
          type="checkbox"
          className="size-4 accent-brand"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
        />
        {label}
      </label>
      {help && <span className="text-label text-ink-secondary">{help}</span>}
    </div>
  );
}

function Problem({ text }: { text: string | null }) {
  return (
    <p role="alert" className="min-h-5 text-body text-tone-problem-fg">
      {text ?? ""}
    </p>
  );
}

function Submit({ form, label = m.continue }: { form: Form; label?: string }) {
  return (
    <div className="flex flex-col gap-2">
      <Problem text={form.problem} />
      <Button type="submit" className="self-start" disabled={form.pending}>
        {form.pending ? m.saving : label}
      </Button>
    </div>
  );
}

const onSubmit = (work: () => void) => (event: FormEvent) => {
  event.preventDefault();
  work();
};

export function CodeStep(props: StepProps) {
  const form = useForm(props);
  const [code, setCode] = useState("");

  const work = async () => {
    if (code.trim() === "") return form.fail({ code: "required" });
    if (await form.submit("code", { code })) props.onDone();
    else setCode("");
  };

  return (
    <form noValidate onSubmit={onSubmit(() => void work())} className="flex flex-col gap-4">
      <Field
        form={form}
        name="code"
        label={m.code.label}
        help={m.code.help}
        type="password"
        value={code}
        onChange={setCode}
        error={form.errors["code"] === "required" ? m.code.required : m.code.wrong}
      />
      <Submit form={form} label={m.code.submit} />
    </form>
  );
}

const DETAIL = m.requirements;

function requirementText(item: InstallData["requirements"][number]): string {
  const detail = item.detail ?? {};
  const parts: string[] = [];
  if (typeof detail["version"] === "string") parts.push(DETAIL.version(detail["version"]));
  if (typeof detail["missing"] === "string") parts.push(DETAIL.missing(detail["missing"]));
  if (item.id === "migrations" && "available" in detail) {
    parts.push(DETAIL.migrations.count(Number(detail["applied"]), Number(detail["available"])));
  }
  if (item.id === "trustedProxy" && "hops" in detail) {
    parts.push(DETAIL.trustedProxy.count(Number(detail["hops"])));
  }
  return parts.join(", ");
}

export function RequirementsStep(props: DataProps) {
  const router = useRouter();
  const form = useForm(props);
  const items = props.data.requirements;
  const blocked = items.some((item) => item.level === "fail");

  const work = async () => {
    if (await form.submit("requirements", {})) props.onDone();
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-body text-ink-secondary">{DETAIL.description}</p>
      <ul className="flex flex-col gap-2">
        {items.map((item) => {
          const texts = DETAIL[item.id] as { label: string; fail?: string; warn?: string };
          const advice =
            item.level === "fail" ? texts.fail : item.level === "warn" ? texts.warn : "";
          return (
            <li
              key={item.id}
              data-requirement={item.id}
              data-level={item.level}
              className="flex flex-col gap-1 rounded-lg border border-line-subtle p-3"
            >
              <p className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{texts.label}</span>
                <span
                  className={
                    item.level === "fail"
                      ? "font-semibold text-tone-problem-fg"
                      : item.level === "warn"
                        ? "font-semibold"
                        : "text-ink-secondary"
                  }
                >
                  {DETAIL.level[item.level]}
                </span>
              </p>
              <p className="text-label text-ink-secondary">{requirementText(item)}</p>
              {advice && <p className="text-body">{advice}</p>}
              {item.id === "migrations" && item.level === "fail" && (
                <code className="break-all text-label">{props.data.migrateCommand}</code>
              )}
            </li>
          );
        })}
      </ul>
      {blocked && <p className="text-body">{DETAIL.blocked}</p>}
      <Problem text={form.problem} />
      <div className="flex flex-wrap gap-3">
        <Button variant="outline" onClick={() => router.refresh()}>
          {DETAIL.recheck}
        </Button>
        <Button disabled={blocked || form.pending} onClick={() => void work()}>
          {m.continue}
        </Button>
      </div>
    </div>
  );
}

export function StoreStep(props: DataProps) {
  const form = useForm(props);
  const [values, setValues] = useState(props.data.store);
  const t = m.store;
  const set = (key: keyof typeof values) => (value: string) =>
    setValues((previous) => ({ ...previous, [key]: value }));

  const work = async () => {
    if (await form.submit("store", values)) props.onDone();
  };

  return (
    <form noValidate onSubmit={onSubmit(() => void work())} className="flex flex-col gap-4">
      <p className="text-body text-ink-secondary">{t.description}</p>
      <Field
        form={form}
        name="storeName"
        label={t.storeName}
        value={values.storeName}
        onChange={set("storeName")}
        error={t.errors.storeName}
      />
      <dl className="grid gap-2 text-body sm:grid-cols-2">
        <div>
          <dt className="text-label text-ink-secondary">{t.url}</dt>
          <dd className="break-all">{props.data.appUrl}</dd>
          <dd className="text-label text-ink-secondary">{t.urlHelp}</dd>
        </div>
        <div>
          <dt className="text-label text-ink-secondary">{t.currency}</dt>
          <dd>{t.currencyValue}</dd>
        </div>
      </dl>
      <Field
        form={form}
        name="timezone"
        label={t.timezone}
        value={values.timezone}
        onChange={set("timezone")}
        error={t.errors.timezone}
      />
      <Field
        form={form}
        name="taxRate"
        label={t.taxRate}
        value={values.taxRate}
        onChange={set("taxRate")}
        error={t.errors.taxRate}
      />
      <Field
        form={form}
        name="countries"
        label={t.countries}
        value={values.countries}
        onChange={set("countries")}
        error={t.errors.countries}
      />
      <Submit form={form} />
    </form>
  );
}

const COMPANY_FIELDS: readonly Exclude<keyof CompanyStepValues, "isVatPayer">[] = [
  "legalName",
  "vatId",
  "tradeRegisterNo",
  "phone",
  "email",
  "street",
  "city",
  "county",
  "postalCode",
  "country",
  "iban",
  "bankName",
];

export function CompanyStep(props: DataProps) {
  const form = useForm(props);
  const [values, setValues] = useState(props.data.company);

  const work = async () => {
    if (await form.submit("company", values)) props.onDone();
  };

  const errorText = (name: string) => {
    const code = form.errors[name];
    return company.errors[code as keyof typeof company.errors] ?? m.errors.fix;
  };

  return (
    <form noValidate onSubmit={onSubmit(() => void work())} className="flex flex-col gap-4">
      <p className="text-body text-ink-secondary">{m.company.description}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {COMPANY_FIELDS.map((name) => (
          <Field
            key={name}
            form={form}
            name={name}
            label={company[name]}
            value={values[name]}
            onChange={(value) => setValues((previous) => ({ ...previous, [name]: value }))}
            error={errorText(name)}
          />
        ))}
      </div>
      <Check
        label={company.isVatPayer}
        checked={values.isVatPayer}
        onChange={(isVatPayer) => setValues((previous) => ({ ...previous, isVatPayer }))}
      />
      <Submit form={form} />
    </form>
  );
}

export function AppearanceStep(props: DataProps) {
  const form = useForm(props);
  const t = m.appearance;
  const [values, setValues] = useState(props.data.appearance);
  const [css, setCss] = useState("");
  const [weakContrast, setWeakContrast] = useState(false);
  const [uploadState, setUploadState] = useState<Record<string, string>>({});

  const { preset, accent, logoUrl, faviconUrl } = values;
  useEffect(() => {
    if (!/^#[0-9a-fA-F]{6}$/.test(accent)) return;
    let stale = false;
    const timer = setTimeout(() => {
      void send("preview", { preset, accent, logoUrl, faviconUrl }).then((got) => {
        if (stale || !got.data.ok) return;
        setCss(String(got.data["css"] ?? ""));
        setWeakContrast(((got.data["warnings"] as unknown[]) ?? []).length > 0);
      });
    }, 300);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [preset, accent, logoUrl, faviconUrl]);

  const choose = async (key: "logoUrl" | "faviconUrl", file: File | undefined) => {
    if (!file) return;
    setUploadState((previous) => ({ ...previous, [key]: t.uploading }));
    const got = await upload(file);
    const url = typeof got.data["url"] === "string" ? got.data["url"] : null;
    setUploadState((previous) => ({ ...previous, [key]: url ? t.uploaded : t.uploadFailed }));
    if (url) setValues((previous) => ({ ...previous, [key]: url }));
  };

  const pick = (next: PresetKey) => {
    const found = props.data.presets.find((entry) => entry.key === next);
    setValues((previous) => ({
      ...previous,
      preset: next,
      accent: found?.accent ?? previous.accent,
    }));
  };

  const pickLook = (id: (typeof values)["kit"]) => {
    const kit = props.data.kits.find((entry) => entry.id === id);
    const standard = props.data.presets[0]!;
    setValues((previous) => ({
      ...previous,
      kit: id,
      preset: kit?.preset ?? standard.key,
      accent: kit?.accent ?? standard.accent,
    }));
  };

  const work = async () => {
    if (!/^#[0-9a-fA-F]{6}$/.test(values.accent)) return form.fail({ accent: "accent" });
    if (await form.submit("appearance", values)) props.onDone();
  };

  return (
    <form noValidate onSubmit={onSubmit(() => void work())} className="flex flex-col gap-4">
      <p className="text-body text-ink-secondary">{t.description}</p>
      <fieldset className="flex flex-col gap-2">
        <legend className="text-label">{t.look}</legend>
        {[
          { id: "" as const, name: t.standard, description: t.standardHelp },
          ...props.data.kits,
        ].map((entry) => (
          <label key={entry.id} className="flex min-h-11 items-start gap-2">
            <input
              type="radio"
              name="kit"
              className="mt-1 size-4 accent-brand"
              checked={values.kit === entry.id}
              onChange={() => pickLook(entry.id)}
            />
            <span>
              <span className="block">{entry.name}</span>
              <span className="block text-label text-ink-secondary">{entry.description}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {values.kit ? (
        <fieldset className="flex flex-col gap-2">
          <legend className="text-label">{t.kitTexts}</legend>
          {props.data.kitTexts.map((entry) => (
            <label key={entry.id} className="flex min-h-11 items-start gap-2">
              <input
                type="radio"
                name="kit-texts"
                className="mt-1 size-4 accent-brand"
                checked={values.kitTexts === entry.id}
                onChange={() => setValues((previous) => ({ ...previous, kitTexts: entry.id }))}
              />
              <span>
                <span className="block">{entry.name}</span>
                <span className="block text-label text-ink-secondary">{entry.description}</span>
              </span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <fieldset className="flex flex-col gap-2" hidden={values.kit !== ""}>
        <legend className="text-label">{t.preset}</legend>
        <div className="flex flex-wrap gap-4">
          {props.data.presets.map((entry) => (
            <label key={entry.key} className="flex min-h-11 items-center gap-2 md:min-h-0">
              <input
                type="radio"
                name="preset"
                className="size-4 accent-brand"
                checked={values.preset === entry.key}
                onChange={() => pick(entry.key)}
              />
              {entry.label}
            </label>
          ))}
        </div>
      </fieldset>
      <Field
        form={form}
        name="accent"
        label={t.accent}
        value={values.accent}
        onChange={(value) => setValues((previous) => ({ ...previous, accent: value }))}
        error={t.accentError}
      />
      {(
        [
          ["logoUrl", t.logo, t.chooseLogo],
          ["faviconUrl", t.favicon, t.chooseFavicon],
        ] as const
      ).map(([key, label, button]) => (
        <div key={key} className="flex flex-col gap-1.5">
          <Label htmlFor={`${form.base}-${key}`}>{label}</Label>
          <FileInput
            id={`${form.base}-${key}`}
            accept="image/png,image/jpeg,image/webp,image/avif"
            buttonLabel={button}
            onFilesChange={(files) => void choose(key, files[0])}
          />
          <p role="status" className="min-h-5 text-label text-ink-secondary">
            {uploadState[key] ?? ""}
          </p>
        </div>
      ))}
      <div className="flex flex-col gap-2">
        <h3 className="text-label">{t.preview}</h3>
        <AppearancePreview
          css={css}
          settings={props.data.previewSettings}
          storeName={props.data.store.storeName}
          logoUrl={values.logoUrl}
          updating={css === ""}
        />
        {weakContrast && <p className="text-label">{t.contrast}</p>}
      </div>
      <Submit form={form} />
    </form>
  );
}

/** Formularul SMTP din Setări, cu cererile asistentului în locul acțiunilor din admin. */
export function EmailStep(props: DataProps) {
  const form = useForm(props);
  const request = async <T,>(action: string, body: unknown, fallback: T): Promise<T> => {
    const got = await send(action, body);
    if (got.status === 401 || got.status === 409) props.onStale();
    return got.status === 200 ? (got.data as T) : fallback;
  };
  const actions: SmtpActions = {
    save: (input) => request("smtp-save", input, { ok: false, errors: {} }),
    testConnection: () => request("smtp-test", {}, { ok: false, code: "failed" }),
    sendTest: (input) => request("smtp-test-email", input, { ok: false, code: "failed" }),
  };

  const work = async () => {
    if (await form.submit("email", {})) props.onDone();
  };

  return (
    <div className="flex flex-col gap-4">
      <p className="text-body text-ink-secondary">{m.email.description}</p>
      <SmtpForm canWrite actions={actions} initial={props.data.smtp} />
      <Problem text={form.problem} />
      <Button className="self-start" disabled={form.pending} onClick={() => void work()}>
        {m.email.skip}
      </Button>
    </div>
  );
}

export function ContentStep(props: DataProps) {
  const form = useForm(props);
  const t = m.content;
  const [legalDrafts, setLegalDrafts] = useState(true);
  const [menus, setMenus] = useState(true);
  const [demo, setDemo] = useState(false);

  const work = async () => {
    if (await form.submit("content", { legalDrafts, menus, demo })) props.onDone();
  };

  return (
    <form noValidate onSubmit={onSubmit(() => void work())} className="flex flex-col gap-4">
      <p className="text-body text-ink-secondary">{t.description}</p>
      <Check label={t.legal} help={t.legalHelp} checked={legalDrafts} onChange={setLegalDrafts} />
      <Check label={t.menus} checked={menus} onChange={setMenus} />
      {!props.data.demoExists && (
        <Check label={t.demo} help={t.demoHelp} checked={demo} onChange={setDemo} />
      )}
      {form.errors["demo"] && <p className="text-body">{t.demoBusy}</p>}
      <Submit form={form} />
    </form>
  );
}

export function FinalizeStep(props: DataProps & { onFinished: () => void }) {
  const form = useForm(props);
  const t = m.finalize;
  const min = props.data.minPasswordLength;
  const [values, setValues] = useState({
    name: "",
    email: "",
    password: "",
    passwordConfirm: "",
  });
  const set = (key: keyof typeof values) => (value: string) =>
    setValues((previous) => ({ ...previous, [key]: value }));

  const work = async () => {
    const found: Errors = {};
    if (values.name.trim() === "") found["name"] = "name";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) found["email"] = "email";
    if (values.password.length < min || values.password.length > 128)
      found["password"] = "password";
    else if (values.password !== values.passwordConfirm) found["passwordConfirm"] = "same";
    if (Object.keys(found).length > 0) return form.fail(found);
    if (await form.submit("finalize", values)) props.onFinished();
  };

  return (
    <form noValidate onSubmit={onSubmit(() => void work())} className="flex flex-col gap-4">
      <p className="text-body text-ink-secondary">{t.description}</p>
      <Field
        form={form}
        name="name"
        label={t.name}
        autoComplete="name"
        value={values.name}
        onChange={set("name")}
        error={t.errors.name}
      />
      <Field
        form={form}
        name="email"
        label={t.email}
        autoComplete="email"
        value={values.email}
        onChange={set("email")}
        error={t.errors.email}
      />
      <Field
        form={form}
        name="password"
        label={t.password}
        help={t.passwordHelp(min)}
        type="password"
        autoComplete="new-password"
        value={values.password}
        onChange={set("password")}
        error={t.errors.password(min)}
      />
      <Field
        form={form}
        name="passwordConfirm"
        label={t.passwordConfirm}
        type="password"
        autoComplete="new-password"
        value={values.passwordConfirm}
        onChange={set("passwordConfirm")}
        error={t.errors.passwordConfirm}
      />
      {form.errors["form"] && <p className="text-body text-tone-problem-fg">{t.errors.account}</p>}
      <Submit form={form} label={t.submit} />
    </form>
  );
}
