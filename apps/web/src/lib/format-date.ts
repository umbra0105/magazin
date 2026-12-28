/** Data și ora în fusul magazinului (`regional.timezone`) și în limba lui (`regional.locale`). */
export function formatDateTime(date: Date | string, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone,
  }).format(typeof date === "string" ? new Date(date) : date);
}

/** Doar data, în fusul și limba magazinului. */
export function formatDate(date: Date | string, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone }).format(
    typeof date === "string" ? new Date(date) : date,
  );
}

/**
 * Data scurtă din rândurile compacte de pe telefon: «azi 09:42», «ieri 21:16», «26 dec. 19:03» (din alt an, și anul), în fusul
 * magazinului. `now` se dă din afară, ca rezultatul să nu depindă de ceasul browserului.
 */
export function formatShortWhen(
  date: Date | string,
  now: Date,
  options: { locale: string; timeZone: string; today: string; yesterday: string },
): string {
  const moment = typeof date === "string" ? new Date(date) : date;
  const { locale, timeZone } = options;
  const dayKey = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const key = dayKey.format(moment);
  const todayKey = dayKey.format(now);
  const before = new Date(`${todayKey}T00:00:00Z`);
  before.setUTCDate(before.getUTCDate() - 1);
  const time = new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(moment);
  if (key === todayKey) return `${options.today} ${time}`;
  if (key === before.toISOString().slice(0, 10)) return `${options.yesterday} ${time}`;
  const day = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    ...(key.slice(0, 4) === todayKey.slice(0, 4) ? {} : { year: "numeric" }),
    timeZone,
  }).format(moment);
  return `${day} ${time}`;
}
