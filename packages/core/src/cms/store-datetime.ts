import { localDateTime, zonedLocalToUtc } from "@ecom/shared";

/**
 * Datele scrise în admin pentru conținut programat (bannere, articole): «zz.ll.aaaa oo:mm», în ora magazinului
 * (`regional.timezone`); în baza de date se păstrează UTC. Câmp de text, nu widget nativ (care ar arăta în limba
 * browserului). O oră care nu există (trecerea la ora de vară) se mută înainte; una repetată e prima apariție.
 */
const FORMAT = /^\s*(\d{1,2})\.(\d{1,2})\.(\d{4})\s+(\d{1,2}):(\d{2})\s*$/;

export function parseStoreDateTime(text: string, timeZone: string): Date | null {
  const match = FORMAT.exec(text);
  if (!match) return null;
  const [day, month, year, hour, minute] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  if (year < 2000 || year > 2200 || hour > 23 || minute > 59) return null;
  const calendar = new Date(Date.UTC(year, month - 1, day));
  if (calendar.getUTCMonth() !== month - 1 || calendar.getUTCDate() !== day) return null;
  return zonedLocalToUtc({ year, month, day, hour, minute }, timeZone);
}

export function formatStoreDateTime(instant: Date, timeZone: string): string {
  const local = localDateTime(instant, timeZone);
  const two = (value: number): string => String(value).padStart(2, "0");
  return `${two(local.day)}.${two(local.month)}.${local.year} ${two(local.hour)}:${two(local.minute)}`;
}
