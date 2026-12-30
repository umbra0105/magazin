"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { Button, Input, Label, Select } from "@ecom/ui";
import { FilterBar } from "@/components/admin/filter-bar";
import { UntilActive } from "@/components/until-active";
import { looksLikeVoucherCode } from "@/lib/voucher-search";
import { getMessages } from "@/messages";

const m = getMessages().admin.vouchers.list;
const statuses = getMessages().admin.vouchers.statuses;

export interface VoucherFilterValues {
  q: string;
  status: string;
  from: string;
  to: string;
}

/**
 * Filtrele listei de vouchere. Un text care seamănă cu un cod întreg NU pleacă în adresă: se oprește aici, cu explicație.
 */
export function VoucherFilters({
  initial,
  canSearchEmail,
}: {
  initial: VoucherFilterValues;
  canSearchEmail: boolean;
}) {
  const router = useRouter();
  const base = useId();
  const [values, setValues] = useState(initial);
  const [problem, setProblem] = useState<string | null>(null);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (looksLikeVoucherCode(values.q)) {
      setProblem(m.fullCodeRefused);
      document.getElementById(`${base}-q`)?.focus();
      return;
    }
    setProblem(null);
    const query = new URLSearchParams();
    if (values.q.trim()) query.set("q", values.q.trim());
    if (values.status) query.set("stare", values.status);
    if (values.from.trim()) query.set("de-la", values.from.trim());
    if (values.to.trim()) query.set("pana-la", values.to.trim());
    const text = query.toString();
    router.push(`/admin/clienti/vouchere${text ? `?${text}` : ""}`);
  };

  const set = (patch: Partial<VoucherFilterValues>) => setValues((v) => ({ ...v, ...patch }));

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-2" data-voucher-filters>
      <UntilActive>
        <FilterBar
          count={[initial.status, initial.from, initial.to].filter(Boolean).length}
          search={
            <>
              <Label htmlFor={`${base}-q`}>{m.searchLabel}</Label>
              <Input
                id={`${base}-q`}
                value={values.q}
                maxLength={80}
                autoComplete="off"
                enterKeyHint="search"
                aria-invalid={problem ? true : undefined}
                aria-describedby={`${base}-help${problem ? ` ${base}-problem` : ""}`}
                onChange={(event) => {
                  setProblem(null);
                  set({ q: event.target.value });
                }}
              />
            </>
          }
          submit={
            <Button type="submit" variant="outline">
              {m.search}
            </Button>
          }
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${base}-status`}>{m.statusLabel}</Label>
            <Select
              id={`${base}-status`}
              value={values.status}
              onChange={(event) => set({ status: event.target.value })}
            >
              <option value="">{m.anyStatus}</option>
              {Object.entries(statuses).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${base}-from`}>{m.from}</Label>
            <Input
              id={`${base}-from`}
              value={values.from}
              maxLength={10}
              placeholder={m.dateHelp}
              className="max-w-40"
              onChange={(event) => set({ from: event.target.value })}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${base}-to`}>{m.to}</Label>
            <Input
              id={`${base}-to`}
              value={values.to}
              maxLength={10}
              placeholder={m.dateHelp}
              className="max-w-40"
              onChange={(event) => set({ to: event.target.value })}
            />
          </div>
        </FilterBar>
        <p id={`${base}-help`} className="text-label text-ink-secondary">
          {canSearchEmail ? m.searchHelp : m.searchByEmailOnly}
        </p>
        {problem ? (
          <p id={`${base}-problem`} role="alert" className="text-label text-tone-problem-fg">
            {problem}
          </p>
        ) : null}
      </UntilActive>
    </form>
  );
}
