import { parsePeriodQuery, type ParsedPeriodQuery } from "@ecom/core";

/**
 * Parametrii de perioadă din adresa unui raport (`perioada`, `de`, `pana`): aceeași funcție ca la export (`parsePeriodQuery`), deci aceeași
 * perioadă pe ecran și în fișier. Zilele sunt cele din fusul orar al magazinului; fără parametri, ultimele 30 de zile.
 */
export type SearchParams = Record<string, string | string[] | undefined>;
export type ParsedPeriod = ParsedPeriodQuery;

export const one = (value: string | string[] | undefined): string | undefined =>
  Array.isArray(value) ? value[0] : value;

export function parsePeriodParams(params: SearchParams, timeZone: string, now: Date): ParsedPeriod {
  return parsePeriodQuery(
    { perioada: one(params["perioada"]), de: one(params["de"]), pana: one(params["pana"]) },
    timeZone,
    now,
  );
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
