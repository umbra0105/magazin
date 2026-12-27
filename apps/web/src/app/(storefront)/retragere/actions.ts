"use server";

import { headers } from "next/headers";
import { parseWithdrawalInput, resolveClientIp, type WithdrawalFieldCode } from "@ecom/core";
import { getLogger, ValidationError } from "@ecom/shared";
import type { WithdrawalState, WithdrawalValues } from "@/lib/withdrawal-state";
import { formatDateTime } from "@/lib/format-date";
import { getSettings } from "@/lib/services";
import { getWithdrawalService } from "@/lib/withdrawal";

const text = (form: FormData, name: string): string => String(form.get(name) ?? "");

/** Codurile de eroare pe câmp ale validării din nucleu; orice altă eroare se ridică mai departe. */
function fieldErrors(error: unknown): Partial<Record<string, WithdrawalFieldCode>> {
  if (!(error instanceof ValidationError)) throw error;
  const details = error.details as { fields?: Record<string, WithdrawalFieldCode> };
  return details.fields ?? {};
}

/**
 * Cei doi pași ai retragerii: «Continuă» arată declarația, «Confirmați retragerea» o trimite. Răspunsul nu spune niciodată
 * dacă există comanda sau adresa.
 */
export async function withdrawalAction(
  _previous: WithdrawalState,
  form: FormData,
): Promise<WithdrawalState> {
  const values: WithdrawalValues = {
    name: text(form, "name").slice(0, 200),
    orderRef: text(form, "orderRef").slice(0, 80),
    email: text(form, "email").slice(0, 300),
    items: text(form, "items").slice(0, 2000),
  };
  const clientKey = text(form, "clientKey").slice(0, 64);
  const intent = text(form, "intent");
  if (intent === "back") return { step: "edit", values, clientKey, errors: {} };
  try {
    parseWithdrawalInput({ ...values, clientKey });
  } catch (error) {
    return { step: "edit", values, clientKey, errors: fieldErrors(error) };
  }
  if (intent !== "confirm") return { step: "review", values, clientKey };
  try {
    const auth = await getSettings().getGroup("auth");
    const result = await getWithdrawalService().submit(
      { ...values, clientKey },
      { ip: resolveClientIp(await headers(), auth) },
    );
    if (result.outcome === "limited") {
      return { step: "review", values, clientKey, problem: "limited" };
    }
    const regional = await getSettings().getGroup("regional");
    return {
      step: "done",
      values,
      clientKey,
      number: result.number,
      submittedAt: formatDateTime(result.submittedAt, regional.locale, regional.timezone),
    };
  } catch (error) {
    // fără date personale în log: doar faptul că trimiterea nu a reușit
    getLogger().error(
      { error: (error as Error).name },
      "declarația de retragere nu a putut fi salvată",
    );
    return { step: "review", values, clientKey, problem: "failed" };
  }
}
