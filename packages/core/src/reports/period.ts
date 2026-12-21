import { DomainError, localDateTime, zonedLocalToUtc } from "@ecom/shared";
import { isValidCalendarDate } from "../inventory/workdays";

/**
 * Perioadele rapoartelor și ale indicatorilor din Panou (Faza 20a, `docs/RAPOARTE.md` §1). Ziua e ziua LOCALĂ a magazinului
 * (`regional.timezone`), nu UTC; un interval e `[de la, până la)` în UTC, deci include ziua întreagă la ambele capete, inclusiv
 * zilele de 23 sau 25 de ore ale schimbării orei. Perioada anterioară are aceeași durată, imediat înainte. Funcții pure: ceasul
 * se primește ca argument.
 */

export const MAX_REPORT_DAYS = 400;
export const REPORT_PRESETS = [
  "today",
  "yesterday",
  "last7",
  "last30",
  "thisMonth",
  "lastMonth",
] as const;
export type ReportPreset = (typeof REPORT_PRESETS)[number];

export type ReportPeriodInput = { preset: ReportPreset } | { from: string; to: string };

export interface ReportPeriod {
  /** Începutul primei zile (inclusiv), în UTC. */
  from: Date;
  /** Începutul zilei de după ultima (exclusiv), în UTC. */
  to: Date;
  /** Prima și ultima zi locală (`AAAA-LL-ZZ`), incluse. */
  firstDay: string;
  lastDay: string;
  days: number;
}

export class ReportPeriodError extends DomainError {
  constructor(code: "REPORT_PERIOD_INVALID" | "REPORT_PERIOD_TOO_LONG", message: string) {
    super(code, message);
  }
}

const DAY_MS = 86_400_000;
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

const dayNumber = (day: string): number => {
  const m = ISO_DAY.exec(day);
  if (!m) throw new ReportPeriodError("REPORT_PERIOD_INVALID", "Data nu e în formatul AAAA-LL-ZZ");
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / DAY_MS;
};

const dayKey = (days: number): string => {
  const d = new Date(days * DAY_MS);
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
};

/** Zi calendaristică + `delta` zile (peste luni, ani și 29 februarie). */
export function addCalendarDays(day: string, delta: number): string {
  return dayKey(dayNumber(day) + delta);
}

const todayIn = (now: Date, timeZone: string): string => {
  const l = localDateTime(now, timeZone);
  return `${String(l.year).padStart(4, "0")}-${String(l.month).padStart(2, "0")}-${String(l.day).padStart(2, "0")}`;
};

/** Începutul zilei locale `day`, ca moment UTC. */
export function startOfLocalDay(day: string, timeZone: string): Date {
  const m = ISO_DAY.exec(day);
  if (!m) throw new ReportPeriodError("REPORT_PERIOD_INVALID", "Data nu e în formatul AAAA-LL-ZZ");
  return zonedLocalToUtc(
    {
      year: Number(m[1]),
      month: Number(m[2]),
      day: Number(m[3]),
      hour: 0,
      minute: 0,
      second: 0,
      millisecond: 0,
    },
    timeZone,
  );
}

function build(firstDay: string, lastDay: string, timeZone: string): ReportPeriod {
  const days = dayNumber(lastDay) - dayNumber(firstDay) + 1;
  if (days < 1) {
    throw new ReportPeriodError("REPORT_PERIOD_INVALID", "Data de început e după data de sfârșit");
  }
  if (days > MAX_REPORT_DAYS) {
    throw new ReportPeriodError(
      "REPORT_PERIOD_TOO_LONG",
      `Intervalul poate avea cel mult ${MAX_REPORT_DAYS} de zile; restrânge perioada`,
    );
  }
  return {
    from: startOfLocalDay(firstDay, timeZone),
    to: startOfLocalDay(addCalendarDays(lastDay, 1), timeZone),
    firstDay,
    lastDay,
    days,
  };
}

/** Rezolvă o presetare sau un interval liber (zile calendaristice, incluse) în ziua locală a magazinului. */
export function resolveReportPeriod(
  input: ReportPeriodInput,
  timeZone: string,
  now: Date,
): ReportPeriod {
  if ("preset" in input) {
    const today = todayIn(now, timeZone);
    switch (input.preset) {
      case "today":
        return build(today, today, timeZone);
      case "yesterday": {
        const yesterday = addCalendarDays(today, -1);
        return build(yesterday, yesterday, timeZone);
      }
      case "last7":
        return build(addCalendarDays(today, -6), today, timeZone);
      case "last30":
        return build(addCalendarDays(today, -29), today, timeZone);
      case "thisMonth":
        return build(`${today.slice(0, 8)}01`, today, timeZone);
      case "lastMonth": {
        const firstOfThis = `${today.slice(0, 8)}01`;
        const lastOfPrevious = addCalendarDays(firstOfThis, -1);
        return build(`${lastOfPrevious.slice(0, 8)}01`, lastOfPrevious, timeZone);
      }
      default:
        throw new ReportPeriodError("REPORT_PERIOD_INVALID", "Presetarea nu există");
    }
  }
  if (!isValidCalendarDate(input.from) || !isValidCalendarDate(input.to)) {
    throw new ReportPeriodError(
      "REPORT_PERIOD_INVALID",
      "Datele trebuie să fie zile care există, în formatul AAAA-LL-ZZ",
    );
  }
  return build(input.from, input.to, timeZone);
}

/** Aceeași durată, imediat înainte de `period`. */
export function previousPeriod(period: ReportPeriod, timeZone: string): ReportPeriod {
  const lastDay = addCalendarDays(period.firstDay, -1);
  const firstDay = addCalendarDays(period.firstDay, -period.days);
  return {
    from: startOfLocalDay(firstDay, timeZone),
    to: period.from,
    firstDay,
    lastDay,
    days: period.days,
  };
}

/**
 * Variația față de perioada anterioară, în ZECIMI de procent (întreg: 125 = +12,5%), rotunjită la zecime cu jumătățile în sus (în
 * valoare absolută). Perioada anterioară 0 → `null` (nu «∞» și nu «0%»). Aritmetică pe `bigint`, fără `float`.
 */
export function variationTenths(current: number, previous: number): number | null {
  if (previous === 0) return null;
  const numerator = BigInt(current - previous) * 1000n;
  const denominator = BigInt(Math.abs(previous));
  const negative = numerator < 0n !== previous < 0n;
  const magnitude = numerator < 0n ? -numerator : numerator;
  const rounded = (2n * magnitude + denominator) / (2n * denominator);
  return Number(negative ? -rounded : rounded);
}

/** «+12,5%», «−10,0%», «0,0%»; `null` → «—». */
export function formatVariationTenths(tenths: number | null): string {
  if (tenths === null) return "—";
  const sign = tenths > 0 ? "+" : tenths < 0 ? "−" : "";
  const abs = Math.abs(tenths);
  return `${sign}${Math.floor(abs / 10)},${abs % 10}%`;
}

/**
 * Valoarea medie a comenzii = Vânzări ÷ Comenzi, împărțire întreagă cu rotunjire la cel mai apropiat ban (jumătățile în sus):
 * `(2·V + C) ÷ (2·C)`. Fără comenzi: `null`. Aritmetică pe `bigint`.
 */
export function averageOrderMinor(salesMinor: number, orders: number): number | null {
  if (orders <= 0) return null;
  const c = BigInt(orders);
  return Number((2n * BigInt(salesMinor) + c) / (2n * c));
}

export type PeriodQuery = Readonly<Record<string, string | undefined>>;

export interface ParsedPeriodQuery {
  period: ReportPeriod | null;
  preset: ReportPreset | null;
  /** Valorile pentru formularul de interval liber (zilele perioadei rezolvate sau ce a tastat utilizatorul). */
  from: string;
  to: string;
  error: "invalid" | "tooLong" | null;
}

/**
 * Perioada dintr-o adresă: `perioada` (o presetare) sau `de` și `pana` (zile `AAAA-LL-ZZ`, incluse). Fără ele, ultimele 30 de zile. O
 * perioadă greșită nu aruncă: întoarce eroarea (`invalid` sau `tooLong`), ca pagina să o arate și exportul să o refuze. Aceeași funcție
 * pentru ecrane și pentru export, deci aceeași perioadă pe ecran și în fișier.
 */
export function parsePeriodQuery(
  query: PeriodQuery,
  timeZone: string,
  now: Date,
): ParsedPeriodQuery {
  const preset = REPORT_PRESETS.find((p) => p === query["perioada"]) ?? null;
  const resolved = (period: ReportPeriod, used: ReportPreset | null): ParsedPeriodQuery => ({
    period,
    preset: used,
    from: period.firstDay,
    to: period.lastDay,
    error: null,
  });
  if (preset) return resolved(resolveReportPeriod({ preset }, timeZone, now), preset);
  const from = query["de"];
  const to = query["pana"];
  if (from !== undefined || to !== undefined) {
    try {
      return resolved(resolveReportPeriod({ from: from ?? "", to: to ?? "" }, timeZone, now), null);
    } catch (error) {
      const tooLong = error instanceof ReportPeriodError && error.code === "REPORT_PERIOD_TOO_LONG";
      return {
        period: null,
        preset: null,
        from: from ?? "",
        to: to ?? "",
        error: tooLong ? "tooLong" : "invalid",
      };
    }
  }
  return resolved(resolveReportPeriod({ preset: "last30" }, timeZone, now), "last30");
}
