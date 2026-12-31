"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button, Input, Label, Select, Textarea } from "@ecom/ui";
import {
  activateVoucherSale,
  saveVoucherSettings,
} from "@/app/(admin)/admin/setari/vouchere/actions";
import { getMessages } from "@/messages";
import { UntilActive } from "@/components/until-active";

const m = getMessages().admin.vouchers.settings;

export interface VoucherSettingsValues {
  taxMode: "" | "single_purpose";
  validityDays: string;
  expiryWarningDays: string;
  denominations: string;
  codePrefix: string;
  consentText: string;
  attemptWindowMinutes: string;
  attemptsPerIp: string;
  attemptsPerSession: string;
}

type TextField = Exclude<keyof VoucherSettingsValues, "taxMode">;

/** Setările voucherelor cadou și activarea vânzării (Faza 15c). Mesaje proprii în română, focus pe primul câmp greșit. */
export function VoucherSettingsForm({
  initial,
  saleProductId,
  canSell,
}: {
  initial: VoucherSettingsValues;
  /** Produsul «Voucher cadou», dacă vânzarea a fost deja activată. */
  saleProductId: string | null;
  /** Tratamentul TVA e salvat: vânzarea se poate activa. */
  canSell: boolean;
}) {
  const router = useRouter();
  const base = useId();
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saleStatus, setSaleStatus] = useState<string | null>(null);
  const [saleProblem, setSaleProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const [activating, startSale] = useTransition();

  const set = (patch: Partial<VoucherSettingsValues>) => {
    setStatus(null);
    setForm((previous) => ({ ...previous, ...patch }));
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (pending) return;
    setProblem(null);
    setStatus(null);
    start(async () => {
      try {
        const result = await saveVoucherSettings(form);
        if (result.ok) {
          setErrors({});
          setStatus(m.saved);
          router.refresh();
          return;
        }
        setErrors(result.errors);
        setProblem(m.failed);
        const first = Object.keys(result.errors)[0];
        if (first) document.getElementById(`${base}-${first}`)?.focus();
      } catch {
        setProblem(m.failed);
      }
    });
  };

  const activate = () =>
    startSale(async () => {
      setSaleProblem(null);
      setSaleStatus(null);
      try {
        const result = await activateVoucherSale({});
        if (result.ok) {
          setSaleStatus(m.activated);
          router.refresh();
        } else {
          setSaleProblem(result.message);
        }
      } catch {
        setSaleProblem(m.failed);
      }
    });

  const errorOf = (name: string) =>
    errors[name] ? (
      <p id={`${base}-${name}-error`} role="alert" className="text-label text-tone-problem-fg">
        {m.invalid}
      </p>
    ) : null;
  const describedBy = (name: string, help: boolean) =>
    [help ? `${base}-${name}-help` : null, errors[name] ? `${base}-${name}-error` : null]
      .filter(Boolean)
      .join(" ") || undefined;

  const field = (name: TextField, label: string, help?: string) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${base}-${name}`}>{label}</Label>
      <Input
        id={`${base}-${name}`}
        name={name}
        autoComplete="off"
        value={form[name]}
        aria-invalid={errors[name] ? true : undefined}
        aria-describedby={describedBy(name, help !== undefined)}
        onChange={(event) => set({ [name]: event.target.value })}
      />
      {help ? (
        <p id={`${base}-${name}-help`} className="text-label text-ink-secondary">
          {help}
        </p>
      ) : null}
      {errorOf(name)}
    </div>
  );

  return (
    <div className="flex max-w-3xl flex-col gap-8">
      <form noValidate onSubmit={submit} className="flex flex-col gap-4" data-voucher-settings>
        <UntilActive>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${base}-taxMode`}>{m.taxMode}</Label>
            <Select
              id={`${base}-taxMode`}
              value={form.taxMode}
              aria-describedby={`${base}-taxMode-warning ${base}-taxMode-help`}
              onChange={(event) =>
                set({ taxMode: event.target.value as VoucherSettingsValues["taxMode"] })
              }
            >
              <option value="">{m.taxModeNone}</option>
              <option value="single_purpose">{m.taxModeSingle}</option>
            </Select>
            <p
              id={`${base}-taxMode-warning`}
              className="rounded-lg bg-tone-warning-bg p-3 text-body text-tone-warning-fg"
            >
              {m.taxModeWarning}
            </p>
            <p id={`${base}-taxMode-help`} className="text-label text-ink-secondary">
              {m.taxModeExplain}
            </p>
            {errorOf("taxMode")}
          </div>
          <div className="grid gap-4 md:grid-cols-2">
            {field("validityDays", m.validityDays)}
            {field("expiryWarningDays", m.expiryWarningDays)}
            {field("denominations", m.denominations, m.denominationsHelp)}
            {field("codePrefix", m.codePrefix, m.codePrefixHelp)}
            {field("attemptWindowMinutes", m.attemptWindowMinutes)}
            {field("attemptsPerIp", m.attemptsPerIp)}
            {field("attemptsPerSession", m.attemptsPerSession)}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${base}-consentText`}>{m.consentText}</Label>
            <Textarea
              id={`${base}-consentText`}
              rows={3}
              maxLength={600}
              value={form.consentText}
              aria-invalid={errors["consentText"] ? true : undefined}
              aria-describedby={describedBy("consentText", true)}
              onChange={(event) => set({ consentText: event.target.value })}
            />
            <p id={`${base}-consentText-help`} className="text-label text-ink-secondary">
              {m.consentTextHelp}
            </p>
            {errorOf("consentText")}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={pending}>
              {pending ? m.saving : m.save}
            </Button>
            <p role="status" className="text-body" data-voucher-settings-status>
              {status}
            </p>
          </div>
          {problem ? (
            <p role="alert" className="text-body text-tone-problem-fg">
              {problem}
            </p>
          ) : null}
        </UntilActive>
      </form>
      <section aria-labelledby={`${base}-sale`} className="flex flex-col gap-3" data-voucher-sale>
        <h2 id={`${base}-sale`} className="text-section">
          {m.sale}
        </h2>
        <p className="text-body text-ink-secondary">{m.saleHelp}</p>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="outline"
            onClick={activate}
            disabled={!canSell || activating}
          >
            {activating ? m.activating : m.activate}
          </Button>
          {saleProductId ? (
            <Link href={`/admin/produse/${saleProductId}`} className="underline">
              {m.saleProduct}
            </Link>
          ) : null}
        </div>
        {canSell ? null : <p className="text-label text-ink-secondary">{m.saleBlocked}</p>}
        <p role="status" className="text-body" data-voucher-sale-status>
          {saleStatus}
        </p>
        {saleProblem ? (
          <p role="alert" className="text-body text-tone-problem-fg">
            {saleProblem}
          </p>
        ) : null}
      </section>
    </div>
  );
}
