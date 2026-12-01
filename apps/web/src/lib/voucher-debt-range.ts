import { parseReportDates } from "./return-report";

const DAY_MS = 86_400_000;
const DEFAULT_DAYS = 30;

const dayText = (date: Date): string => date.toISOString().slice(0, 10);

/** Perioada raportului de datorie: implicit ultimele 30 de zile; «până la» include toată ziua. */
export function voucherDebtRange(
  from: string | undefined,
  to: string | undefined,
  now: Date,
): { ok: boolean; from: Date; to: Date; fromText: string; toText: string } {
  const fromText = (from ?? "").trim() || dayText(new Date(now.getTime() - DEFAULT_DAYS * DAY_MS));
  const toText = (to ?? "").trim() || dayText(now);
  const dates = parseReportDates(fromText, toText);
  return {
    ok: dates.ok,
    from: dates.from ?? now,
    to: dates.to ?? now,
    fromText: dates.fromText,
    toText: dates.toText,
  };
}
