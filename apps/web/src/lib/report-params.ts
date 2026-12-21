import {
  REPORT_PRESETS,
  ReportPeriodError,
  resolveReportPeriod,
  type ReportPeriod,
  type ReportPreset,
} from "@ecom/core";

/**
 * Parametrii de perioadă din adresa unui raport: `perioada` (o presetare) sau `de` și `pana` (zile `AAAA-LL-ZZ`, incluse). Fără ei,
 * ultimele 30 de zile. Zilele sunt cele din fusul orar al magazinului. O perioadă greșită (zi care nu există, ordine inversă, peste 400
 * de zile) nu aruncă: întoarce eroarea ca să o arate pagina, cu aceleași valori în formular.
 */

export type SearchParams = Record<string, string | string[] | undefined>;

export const one = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

export interface ParsedPeriod {
  period: ReportPeriod | null;
  preset: ReportPreset | null;
  /** Valorile pentru formularul de interval liber (zilele perioadei rezolvate sau ce a tastat utilizatorul). */
  from: string;
  to: string;
  error: "invalid" | "tooLong" | null;
}

export function parsePeriodParams(params: SearchParams, timeZone: string, now: Date): ParsedPeriod {
  const rawPreset = one(params["perioada"]);
  const rawFrom = one(params["de"]);
  const rawTo = one(params["pana"]);
  const preset = REPORT_PRESETS.find((p) => p === rawPreset) ?? null;
  const fallback = (): ParsedPeriod => {
    const period = resolveReportPeriod({ preset: "last30" }, timeZone, now);
    return { period, preset: "last30", from: period.firstDay, to: period.lastDay, error: null };
  };
  try {
    if (preset) {
      const period = resolveReportPeriod({ preset }, timeZone, now);
      return { period, preset, from: period.firstDay, to: period.lastDay, error: null };
    }
    if (rawFrom !== undefined || rawTo !== undefined) {
      const from = rawFrom ?? "";
      const to = rawTo ?? "";
      try {
        const period = resolveReportPeriod({ from, to }, timeZone, now);
        return { period, preset: null, from, to, error: null };
      } catch (error) {
        const tooLong =
          error instanceof ReportPeriodError && error.code === "REPORT_PERIOD_TOO_LONG";
        return { period: null, preset: null, from, to, error: tooLong ? "tooLong" : "invalid" };
      }
    }
    return fallback();
  } catch {
    return fallback();
  }
}

/** Parametrii de perioadă ca `URLSearchParams` (pentru legături, paginare și export). */
export function periodSearch(parsed: ParsedPeriod): URLSearchParams {
  const search = new URLSearchParams();
  if (parsed.preset) search.set("perioada", parsed.preset);
  else if (parsed.period) {
    search.set("de", parsed.period.firstDay);
    search.set("pana", parsed.period.lastDay);
  }
  return search;
}
