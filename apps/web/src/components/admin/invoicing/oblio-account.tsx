"use client";

import { useRouter } from "next/navigation";
import { useId, useState, useTransition } from "react";
import { Button, Label, Select } from "@ecom/ui";
import {
  readOblioAccount,
  saveInvoicingConfig,
  saveOblioDischargeManagement,
  type OblioAccountResult,
} from "@/app/(admin)/admin/setari/facturare/actions";
import { getMessages } from "@/messages";
import { UntilActive } from "@/components/until-active";

const m = getMessages().admin.invoicing.settings.oblio;

type Management = { workStation: string; management: string };
type Account = Extract<OblioAccountResult, { ok: true }>;

const keyOf = (value: Management | null): string =>
  value ? JSON.stringify([value.workStation, value.management]) : "";
const labelOf = (value: Management): string =>
  value.workStation ? `${value.management} (${value.workStation})` : value.management;

/** Alegerea firmei, a seriilor și a gestiunii de descărcare din ce există în contul Oblio. */
export function OblioAccount({
  canWrite,
  values,
  discharge,
  dischargeNotRead,
}: {
  canWrite: boolean;
  values: Record<string, string>;
  discharge: Management | null;
  /** Gestiunea salvată nu e printre cele din care se citește stocul, deci facturile nu descarcă. */
  dischargeNotRead: boolean;
}) {
  const router = useRouter();
  const id = useId();
  const [account, setAccount] = useState<Account | null>(null);
  const [choice, setChoice] = useState({ cif: "", invoiceSeries: "", proformaSeries: "" });
  const [management, setManagement] = useState<Management | null>(discharge);
  const [status, setStatus] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const read = (cif = "") => {
    setStatus(null);
    setProblem(null);
    start(async () => {
      const result = await readOblioAccount({ cif });
      if (!result.ok) {
        setProblem(result.message);
        return;
      }
      setAccount(result);
      const keep = (saved: string | undefined, list: string[]) =>
        saved && list.includes(saved) ? saved : (list[0] ?? "");
      setChoice({
        cif: result.cif,
        invoiceSeries: keep(values["invoiceSeries"], result.series.invoice),
        proformaSeries: keep(values["proformaSeries"], result.series.proforma),
      });
    });
  };

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    if (!canWrite || pending || !account) return;
    setStatus(null);
    setProblem(null);
    start(async () => {
      const credentials = Object.fromEntries(
        Object.entries(choice).filter(([key, value]) => value !== "" && value !== values[key]),
      );
      const saved = await saveInvoicingConfig({ provider: "oblio", credentials });
      if (!saved.ok) {
        setProblem(m.saveFailed);
        return;
      }
      const stock = await saveOblioDischargeManagement({ management });
      if (!stock.ok) {
        setProblem(m.saveFailed);
        return;
      }
      setStatus(m.saved);
      router.refresh();
    });
  };

  const managements = account?.managements ?? [];
  const known = management && managements.some((item) => keyOf(item) === keyOf(management));
  const select = (name: keyof typeof choice, label: string, options: Array<[string, string]>) => (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={`${id}-${name}`}>{label}</Label>
      <Select
        id={`${id}-${name}`}
        value={choice[name]}
        disabled={!canWrite || pending}
        onChange={(event) => {
          setStatus(null);
          setChoice({ ...choice, [name]: event.target.value });
          if (name === "cif") read(event.target.value);
        }}
      >
        {options.length === 0 && <option value="">{m.none}</option>}
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </Select>
    </div>
  );

  return (
    <form noValidate onSubmit={save} className="flex flex-col gap-4" data-oblio-account>
      <UntilActive>
        <p className="text-body text-ink-secondary">{m.help}</p>
        <p className="text-body" data-oblio-discharge>
          {discharge ? m.dischargeNow(labelOf(discharge)) : m.dischargeNone}
        </p>
        {dischargeNotRead && (
          <p
            role="alert"
            data-oblio-discharge-not-read
            className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
          >
            {m.dischargeNotRead}
          </p>
        )}
        <div>
          <Button
            type="button"
            variant="outline"
            disabled={!canWrite || pending}
            onClick={() => read()}
          >
            {pending ? m.reading : m.read}
          </Button>
        </div>
        {account && (
          <>
            <div className="grid gap-4 md:grid-cols-2">
              {select(
                "cif",
                m.company,
                account.companies.map((c) => [c.cif, `${c.name} (${c.cif})`]),
              )}
              {select(
                "invoiceSeries",
                m.invoiceSeries,
                account.series.invoice.map((s) => [s, s]),
              )}
              {select(
                "proformaSeries",
                m.proformaSeries,
                account.series.proforma.map((s) => [s, s]),
              )}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-management`}>{m.discharge}</Label>
                <Select
                  id={`${id}-management`}
                  value={keyOf(management)}
                  disabled={!canWrite || pending}
                  onChange={(event) => {
                    setStatus(null);
                    setManagement(
                      managements.find((item) => keyOf(item) === event.target.value) ?? null,
                    );
                  }}
                >
                  <option value="">{m.dischargeOff}</option>
                  {management && !known && (
                    <option value={keyOf(management)}>{m.gone(labelOf(management))}</option>
                  )}
                  {managements.map((item) => (
                    <option key={keyOf(item)} value={keyOf(item)}>
                      {labelOf(item)}
                    </option>
                  ))}
                </Select>
                <span className="text-label text-ink-secondary">{m.dischargeHelp}</span>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Button type="submit" disabled={!canWrite || pending}>
                {m.save}
              </Button>
            </div>
          </>
        )}
        <span role="status" aria-live="polite" className="text-body text-ink-secondary">
          {status}
        </span>
        {problem && (
          <p
            role="alert"
            className="rounded-lg bg-tone-problem-bg p-3 text-body text-tone-problem-fg"
          >
            {problem}
          </p>
        )}
      </UntilActive>
    </form>
  );
}
